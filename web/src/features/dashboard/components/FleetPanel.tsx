import { Button } from "@/components/ui/button";
import { StatusPill, type Tone } from "@/components/ui/status-pill";
import type { Alert, Robot } from "../types";

function robotState(r: Robot, now: number, offlineAlert: boolean): [Tone, string] {
  if (r.theft_state === "theft") return ["danger", "Theft alert"];
  if (r.locked) return ["danger", "Locked"];
  if (offlineAlert || !r.last_seen_at || now - Date.parse(r.last_seen_at) > 60_000 || r.status === "offline") return ["danger", "Offline"];
  if (r.status === "stuck") return ["warning", "Stuck"];
  if (r.status === "busy") return ["info", "Delivering"];
  if (r.status === "charging") return ["info", "Charging"];
  return ["success", "Ready"];
}

function ago(iso: string | null, now: number) {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
}

type Props = { robots: Robot[]; alerts: Alert[]; now: number; onUnlock?: (robotId: string) => void };

export function FleetPanel({ robots, alerts, now, onUnlock }: Props) {
  return (
    <section aria-labelledby="fleet-h" className="rounded-lg border border-border bg-surface p-4">
      <h2 id="fleet-h" className="text-xl">Robots</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {robots.map((r) => {
          const [tone, label] = robotState(r, now, alerts.some((a) => a.robot_id === r.id && a.type === "offline"));
          const battery = r.battery ?? 0;
          return (
            <li key={r.id} className="rounded-md bg-surface-alt p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-heading">{r.name}</span>
                <StatusPill tone={tone}>{label}</StatusPill>
              </div>
              <p className="mt-1 text-sm">{r.floors?.label ?? "Unknown floor"} · {r.zones?.name ?? "—"}</p>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-border" role="meter" aria-valuenow={battery} aria-valuemin={0} aria-valuemax={100} aria-label={`${r.name} battery`}>
                  <div className={`h-full ${battery < 20 ? "bg-danger" : battery < 40 ? "bg-warning" : "bg-success"}`} style={{ width: `${battery}%` }} />
                </div>
                <span className="w-16 text-right text-xs text-muted">{battery}%{battery < 20 ? " low" : ""}</span>
              </div>
              <p className="mt-1 text-xs text-muted">Last seen {ago(r.last_seen_at, now)}</p>
              {r.theft_state === "theft" && r.lat != null && r.lng != null ? (
                <a className="mt-1 block text-xs font-semibold text-danger underline" target="_blank" rel="noreferrer"
                   href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=18/${r.lat}/${r.lng}`}>
                  Tracker: {r.lat.toFixed(5)}, {r.lng.toFixed(5)} — open map
                </a>
              ) : null}
              {onUnlock && (r.locked || r.theft_state === "theft") ? (
                <Button size="sm" variant="secondary" className="mt-2" onClick={() => onUnlock(r.id)}>
                  Robot recovered — unlock
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
