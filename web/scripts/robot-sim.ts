/**
 * Robot simulator + fleet monitor (demo worker).
 *
 *   pnpm sim            realistic timings (offline threshold 5 min)
 *   pnpm sim --demo     compressed timings for live demos (offline threshold 20 s)
 *
 * Type commands while it runs:
 *   theft <robot>    robot is carried off: moves with no command, leaves the geofence, Wi-Fi drops
 *   offline <robot>  Wi-Fi drops only (lift / dead spot) — must NOT trigger theft
 *   stuck <robot>    robot blocked in a corridor
 *   tamper <robot>   enclosure opened
 *   heal <robot>     back to normal, unlocked, alerts resolved
 *   status           print the fleet
 *
 * Talks to the database with the service role. The MQTT transport replaces the
 * direct writes in the next phase; the monitor's rules stay the same.
 */
import { createClient } from "@supabase/supabase-js";
import readline from "node:readline";
import { isTheft, theftSignals, type TheftSignal } from "../src/features/robots/theft-rules";

const DEMO = process.argv.includes("--demo");
const OFFLINE_AFTER_MS = DEMO ? 20_000 : 5 * 60_000;
const SPEED = DEMO ? 0.6 : 1; // multiplier on step durations

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Run with --env-file=.env.local (needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)");
const db = createClient(url, key, { auth: { persistSession: false } });

type Mode = "normal" | "offline" | "stuck" | "theft" | "tamper";
type Step = { level: number; zone: string; ms: number; label: string };
type Job = { requestId: string; steps: Step[]; idx: number; stepEnds: number; phase: "outbound" | "at_door" | "return" };
type SimRobot = {
  id: string; name: string; hotelId: string; battery: number; level: number; zone: string;
  lat: number; lng: number; mode: Mode; job: Job | null; lastTelemetry: number;
};
type Hotel = { id: string; lat: number; lng: number; radius: number; floors: Map<number, string>; zones: Map<string, string> };

const hotels = new Map<string, Hotel>();
const robots = new Map<string, SimRobot>();
const log = (...a: unknown[]) => console.log(new Date().toLocaleTimeString(), ...a);
const jitter = (min: number, max: number) => Math.round((min + Math.random() * (max - min)) * SPEED);

async function boot() {
  const { data: hs, error } = await db.from("hotels").select("id, geofence_lat, geofence_lng, geofence_radius_m");
  if (error) throw error;
  for (const h of hs ?? []) {
    const { data: floors } = await db.from("floors").select("id, level").eq("hotel_id", h.id);
    const { data: zones } = await db.from("zones").select("id, name, floor_id").eq("hotel_id", h.id);
    const levelOf = new Map((floors ?? []).map((f) => [f.id, f.level as number]));
    hotels.set(h.id, {
      id: h.id, lat: h.geofence_lat ?? 0, lng: h.geofence_lng ?? 0, radius: h.geofence_radius_m ?? 150,
      floors: new Map((floors ?? []).map((f) => [f.level as number, f.id as string])),
      zones: new Map((zones ?? []).map((z) => [`${levelOf.get(z.floor_id)}:${z.name}`, z.id as string])),
    });
  }
  const { data: rs } = await db.from("robots").select("id, name, hotel_id, battery").eq("active", true);
  for (const r of rs ?? []) {
    const h = hotels.get(r.hotel_id)!;
    robots.set(r.id, { id: r.id, name: r.name, hotelId: r.hotel_id, battery: r.battery ?? 90, level: 1, zone: "Robot dock",
      lat: h.lat, lng: h.lng, mode: "normal", job: null, lastTelemetry: 0 });
  }
  // Clean slate for the demo.
  await db.from("robots").update({ status: "idle", locked: false, theft_state: "normal", current_request_id: null })
    .in("id", [...robots.keys()]);
  await db.from("alerts").update({ status: "resolved", resolved_at: new Date().toISOString() })
    .in("robot_id", [...robots.keys()]).neq("status", "resolved");
  log(`Simulating ${robots.size} robot(s) across ${hotels.size} hotel(s)${DEMO ? " [demo timings]" : ""}. Type "help".`);
}

function route(fromLevel: number, fromZone: string, toLevel: number, toZone: string): Step[] {
  const steps: Step[] = [];
  if (fromLevel !== toLevel) {
    steps.push({ level: fromLevel, zone: "Lift lobby", ms: jitter(3000, 5000), label: "to lift" });
    steps.push({ level: fromLevel, zone: "Lift lobby", ms: jitter(6000, 12000), label: "waiting for lift" });
    steps.push({ level: toLevel, zone: "Lift lobby", ms: jitter(3000, 5000), label: `riding to floor ${toLevel}` });
  }
  steps.push({ level: toLevel, zone: toZone, ms: jitter(4000, 7000), label: `driving to ${toZone}` });
  void fromZone;
  return steps;
}

async function event(r: SimRobot, kind: string, type: string, payload: Record<string, unknown> = {}) {
  await db.from("robot_events").insert({ hotel_id: r.hotelId, robot_id: r.id, kind, type, payload });
}

async function pickUpJobs() {
  const { data } = await db
    .from("requests")
    .select("id, status, assigned_robot_id, rooms(number, floors(level), zones(name))")
    .eq("assigned_runner_type", "robot")
    .in("status", ["loading", "en_route", "arrived", "delivered", "cancelled"])
    .gte("updated_at", new Date(Date.now() - 6 * 3600_000).toISOString());

  for (const q of data ?? []) {
    const r = robots.get(q.assigned_robot_id!);
    if (!r || r.mode === "theft") continue;
    const room = q.rooms as unknown as { number: string; floors: { level: number }; zones: { name: string } | null };

    if (q.status === "en_route" && (!r.job || r.job.requestId !== q.id)) {
      r.job = { requestId: q.id, steps: route(r.level, r.zone, room.floors.level, room.zones?.name ?? "East wing"), idx: 0, stepEnds: Date.now(), phase: "outbound" };
      await db.from("robots").update({ status: "busy", current_request_id: q.id }).eq("id", r.id);
      await event(r, "command", "dispatch", { request_id: q.id, room: room.number });
      log(`${r.name}: dispatched to room ${room.number}`);
    }
    if (q.status === "loading" && !r.job) {
      await db.from("robots").update({ status: "busy", current_request_id: q.id }).eq("id", r.id);
    }
    if (r.job?.requestId === q.id && (q.status === "delivered" || q.status === "cancelled") && r.job?.phase !== "return") {
      log(`${r.name}: ${q.status === "delivered" ? "guest collected" : "request cancelled"} — returning to dock`);
      if (q.status === "delivered") await event(r, "ack", "compartment_closed", { request_id: q.id });
      r.job = { requestId: q.id, steps: route(r.level, r.zone, 1, "Robot dock"), idx: 0, stepEnds: Date.now(), phase: "return" };
    }
  }
}

async function tickRobot(r: SimRobot, now: number) {
  const h = hotels.get(r.hotelId)!;

  if (r.mode === "theft") {
    // An admin marked the robot recovered on the dashboard: bring it home, then hand back to normal.
    const { data: state } = await db.from("robots").select("theft_state").eq("id", r.id).single();
    if (state?.theft_state === "recovered") {
      r.mode = "normal"; r.lat = h.lat; r.lng = h.lng; r.job = null; r.level = 1; r.zone = "Robot dock";
      await db.from("robots").update({
        theft_state: "normal", locked: false, status: "idle", lat: r.lat, lng: r.lng,
        floor_id: h.floors.get(1), zone_id: h.zones.get("1:Robot dock"), last_seen_at: new Date().toISOString(), current_request_id: null,
      }).eq("id", r.id);
      log(`${r.name}: recovered by staff — back on the dock`);
      return;
    }
    // Carried off: GSM tracker keeps reporting a moving position; Wi-Fi heartbeat is gone.
    r.lat += 0.00012 + Math.random() * 0.00005;
    r.lng += 0.00009;
    await db.from("robots").update({ lat: r.lat, lng: r.lng }).eq("id", r.id);
    await event(r, "telemetry", "motion", { commanded: false, lat: r.lat, lng: r.lng, source: "gsm" });
    return;
  }
  if (r.mode === "offline") return; // no heartbeat at all

  // Locked by the monitor? Stay put.
  const { data: row } = await db.from("robots").select("locked").eq("id", r.id).single();
  if (row?.locked) {
    await db.from("robots").update({ last_seen_at: new Date().toISOString(), status: "locked" }).eq("id", r.id);
    return;
  }

  let status: string = r.job ? "busy" : r.battery < 15 ? "charging" : "idle";
  if (r.mode === "stuck") status = "stuck";

  if (r.job && r.mode !== "stuck" && r.job.phase !== "at_door" && now >= r.job.stepEnds) {
    const step = r.job.steps[r.job.idx];
    if (step) {
      r.level = step.level; r.zone = step.zone;
      r.job.stepEnds = now + step.ms;
      r.job.idx += 1;
      log(`${r.name}: ${step.label} (floor ${step.level})`);
      await event(r, "telemetry", "position", { floor: step.level, zone: step.zone, label: step.label });
    } else if (r.job.phase === "outbound") {
      r.job.phase = "at_door";
      await db.from("requests").update({ status: "arrived" }).eq("id", r.job.requestId).eq("status", "en_route");
      await event(r, "status", "arrived", { request_id: r.job.requestId });
      log(`${r.name}: arrived at the door — waiting for guest PIN`);
    } else {
      r.job = null;
      status = "idle";
      await db.from("robots").update({ current_request_id: null }).eq("id", r.id);
      log(`${r.name}: docked`);
    }
  }

  // Battery: drains while working, charges on the dock.
  if (r.job && Math.random() < 0.2 * (1 / SPEED)) r.battery = Math.max(0, r.battery - 1);
  if (!r.job && r.zone === "Robot dock" && Math.random() < 0.25) r.battery = Math.min(100, r.battery + 1);

  await db.from("robots").update({
    status, battery: r.battery, last_seen_at: new Date().toISOString(),
    floor_id: h.floors.get(r.level), zone_id: h.zones.get(`${r.level}:${r.zone}`), lat: r.lat, lng: r.lng,
  }).eq("id", r.id);

  if (r.mode === "tamper") await event(r, "alert", "tamper", { enclosure: "open" });
  if (now - r.lastTelemetry > 10_000) {
    r.lastTelemetry = now;
    await event(r, "telemetry", "heartbeat", { battery: r.battery, status });
  }
}

// ------------------------------------------------------------------ fleet monitor (server-side rules)
async function raise(hotelId: string, robotId: string, type: string, message: string, data: object = {}) {
  const { error } = await db.from("alerts").insert({ hotel_id: hotelId, robot_id: robotId, type, message, data });
  if (!error) log(`ALERT ${type}: ${message}`);
}
async function resolve(robotId: string, type: string) {
  await db.from("alerts").update({ status: "resolved", resolved_at: new Date().toISOString() })
    .eq("robot_id", robotId).eq("type", type).in("status", ["open", "acknowledged"]);
}

async function monitor(now: number) {
  const { data: rows } = await db.from("robots").select("id, name, hotel_id, last_seen_at, lat, lng, battery, status, theft_state, current_request_id");
  const since = new Date(now - 15_000).toISOString();
  const { data: recent } = await db.from("robot_events").select("robot_id, type, payload").gte("received_at", since).in("type", ["motion", "tamper"]);

  for (const r of rows ?? []) {
    const h = hotels.get(r.hotel_id);
    if (!h || r.theft_state === "recovered") continue; // staff confirmed recovery; simulator is bringing it home
    const mine = (recent ?? []).filter((e) => e.robot_id === r.id);
    const signals: TheftSignal[] = theftSignals(
      {
        lastSeenAt: r.last_seen_at ? Date.parse(r.last_seen_at) : null,
        movingWithoutCommand: mine.some((e) => e.type === "motion" && (e.payload as { commanded?: boolean }).commanded === false && !r.current_request_id),
        lat: r.lat, lng: r.lng,
        tamper: mine.some((e) => e.type === "tamper"),
      },
      { lat: h.lat, lng: h.lng, radiusM: h.radius },
      now,
      OFFLINE_AFTER_MS,
    );

    if (isTheft(signals) && r.theft_state !== "theft") {
      await db.from("robots").update({ theft_state: "theft", locked: true, status: "locked" }).eq("id", r.id);
      await db.from("robot_events").insert({ hotel_id: r.hotel_id, robot_id: r.id, kind: "command", type: "lock", payload: { reason: signals } });
      await raise(r.hotel_id, r.id, "theft", `Possible theft (${signals.join(", ").replaceAll("_", " ")}). Robot locked.`, { signals, lat: r.lat, lng: r.lng });
      continue;
    }
    if (signals.includes("offline")) await raise(r.hotel_id, r.id, "offline", "No signal from robot.");
    else await resolve(r.id, "offline");
    if (signals.includes("tamper")) await raise(r.hotel_id, r.id, "tamper", "Compartment enclosure opened.");
    if (r.status === "stuck") await raise(r.hotel_id, r.id, "stuck", "Robot has not moved — may be blocked.");
    else await resolve(r.id, "stuck");
    if ((r.battery ?? 100) < 20) await raise(r.hotel_id, r.id, "low_battery", `Battery at ${r.battery}%.`);
    else if ((r.battery ?? 0) > 30) await resolve(r.id, "low_battery");
  }
}

// ------------------------------------------------------------------ commands
function command(line: string) {
  const [cmd, name] = line.trim().split(/\s+/);
  if (!cmd) return;
  if (cmd === "help") return console.log("theft|offline|stuck|tamper|heal <robot>, status");
  if (cmd === "status") {
    for (const r of robots.values()) console.log(`  ${r.name.padEnd(8)} ${r.mode.padEnd(8)} ${r.battery}%  floor ${r.level} ${r.zone}${r.job ? `  job ${r.job.phase}` : ""}`);
    return;
  }
  const r = [...robots.values()].find((x) => x.name.toLowerCase() === (name ?? "").toLowerCase());
  if (!r) return console.log(`Unknown robot "${name}". Robots: ${[...robots.values()].map((x) => x.name).join(", ")}`);
  if (cmd === "heal") {
    const h = hotels.get(r.hotelId)!;
    r.mode = "normal"; r.lat = h.lat; r.lng = h.lng; r.job = null; r.level = 1; r.zone = "Robot dock";
    void (async () => {
      await db.from("robots").update({ theft_state: "normal", locked: false, status: "idle", lat: r.lat, lng: r.lng, current_request_id: null }).eq("id", r.id);
      await db.from("alerts").update({ status: "resolved", resolved_at: new Date().toISOString() }).eq("robot_id", r.id).in("status", ["open", "acknowledged"]);
      log(`${r.name}: healed and back on the dock`);
    })();
    return;
  }
  if (["theft", "offline", "stuck", "tamper"].includes(cmd)) {
    r.mode = cmd as Mode;
    if (cmd === "theft") r.job = null;
    log(`${r.name}: simulating ${cmd}`);
    return;
  }
  console.log(`Unknown command "${cmd}". Type help.`);
}

async function main() {
  await boot();
  readline.createInterface({ input: process.stdin }).on("line", command);
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const now = Date.now();
      await pickUpJobs();
      await Promise.all([...robots.values()].map((r) => tickRobot(r, now)));
      await monitor(now);
    } catch (e) {
      log("tick failed:", (e as Error).message);
    } finally {
      running = false;
    }
  }, 1000);
}

main();
