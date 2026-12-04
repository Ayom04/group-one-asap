"use client";

import { useEffect, useRef, useState } from "react";
import { chime } from "../sound";
import { useDashboardData } from "../useDashboardData";
import { AlertsPanel } from "./AlertsPanel";
import { FleetPanel } from "./FleetPanel";
import { RequestCard } from "./RequestCard";
import { StatsBar } from "./StatsBar";

const errorText: Record<string, string> = {
  HR409: "That step isn't allowed from the request's current state. The list has been refreshed.",
};

export function Dashboard({ hotelId, isAdmin }: { hotelId: string; isAdmin: boolean }) {
  const { requests, robots, alerts, live, reload, supabase } = useDashboardData(hotelId);
  const [now, setNow] = useState(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seenRequests = useRef<Set<string> | null>(null);
  const seenAlerts = useRef<Set<string> | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  // Chime on new requests; urgent chime on new alerts.
  useEffect(() => {
    const ids = new Set(requests.map((r) => r.id));
    if (seenRequests.current && [...ids].some((id) => !seenRequests.current!.has(id))) chime();
    seenRequests.current = ids;
  }, [requests]);
  useEffect(() => {
    const ids = new Set(alerts.map((a) => a.id));
    if (seenAlerts.current && [...ids].some((id) => !seenAlerts.current!.has(id))) chime(true);
    seenAlerts.current = ids;
  }, [alerts]);

  async function act(id: string, patch: Record<string, unknown>) {
    setBusyId(id);
    setError(null);
    const { error: e } = await supabase.from("requests").update(patch).eq("id", id);
    if (e) setError(errorText[e.code] ?? e.message);
    await reload();
    setBusyId(null);
  }

  async function ack(id: string) {
    await supabase.from("alerts").update({ status: "acknowledged", acknowledged_at: new Date().toISOString() }).eq("id", id);
    reload();
  }

  // Admin confirms the robot is back: clear theft state, unlock, resolve its alerts.
  async function unlock(robotId: string) {
    setError(null);
    const { error: e } = await supabase
      .from("robots")
      .update({ theft_state: "recovered", locked: false, status: "idle" })
      .eq("id", robotId);
    if (e) return setError("Only a hotel admin can unlock a robot.");
    await supabase
      .from("alerts")
      .update({ status: "resolved", resolved_at: new Date().toISOString() })
      .eq("robot_id", robotId)
      .neq("status", "resolved");
    reload();
  }

  const open = requests.filter((r) => !["delivered", "cancelled"].includes(r.status));
  const theft = alerts.some((a) => a.type === "theft" && a.status === "open");

  return (
    <div>
      {theft ? (
        <div role="alert" className="bg-danger px-4 py-3 text-center font-semibold text-paper">
          Theft alert — a robot has been locked. See Alerts.
        </div>
      ) : null}
      <div className="mx-auto grid max-w-7xl gap-5 p-4 md:p-6 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl">Live requests <span className="text-accent">{open.length}</span></h1>
            <div className="text-sm">
              <span className={live ? "text-success" : "text-warning"}>{live ? "● Live" : "● Reconnecting…"}</span>

            </div>
          </div>
          <StatsBar requests={requests} />
          {error ? <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p> : null}
          {open.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center">
              <p className="font-serif text-2xl text-heading">No open requests</p>
              <p className="text-sm text-muted">New guest requests appear here instantly, oldest first.</p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {open.map((r) => (
                <RequestCard key={r.id} request={r} robots={robots} now={now} busy={busyId === r.id} act={(p) => act(r.id, p)} />
              ))}
            </div>
          )}
        </div>
        <aside className="flex flex-col gap-5">
          <AlertsPanel alerts={alerts} robots={robots} onAck={ack} />
          <FleetPanel robots={robots} alerts={alerts} now={now} onUnlock={isAdmin ? unlock : undefined} />
        </aside>
      </div>
    </div>
  );
}
