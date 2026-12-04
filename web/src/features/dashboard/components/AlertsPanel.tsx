"use client";

import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import type { Alert, Robot } from "../types";

const names: Record<Alert["type"], string> = {
  theft: "Theft alert",
  offline: "Robot offline",
  stuck: "Robot stuck",
  low_battery: "Low battery",
  tamper: "Tamper",
};

export function AlertsPanel({ alerts, robots, onAck }: { alerts: Alert[]; robots: Robot[]; onAck: (id: string) => void }) {
  return (
    <section aria-labelledby="alerts-h" className="rounded-lg border border-border bg-surface p-4">
      <h2 id="alerts-h" className="text-xl">Alerts</h2>
      {alerts.length === 0 ? <p className="mt-2 text-sm text-muted">All clear.</p> : null}
      <ul className="mt-3 flex flex-col gap-2" aria-live="assertive">
        {alerts.map((a) => (
          <li key={a.id} className={`rounded-md p-3 ${a.type === "theft" ? "bg-danger-bg" : "bg-surface-alt"}`}>
            <div className="flex items-center justify-between gap-2">
              <StatusPill tone={a.type === "theft" || a.type === "offline" || a.type === "tamper" ? "danger" : "warning"}>{names[a.type]}</StatusPill>
              <span className="text-xs text-muted">{new Date(a.opened_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
            </div>
            <p className="mt-1 text-sm text-heading">
              {robots.find((r) => r.id === a.robot_id)?.name ? `${robots.find((r) => r.id === a.robot_id)!.name}: ` : ""}{a.message}
            </p>
            {a.status === "open" ? (
              <Button size="sm" variant="secondary" className="mt-2" onClick={() => onAck(a.id)}>Acknowledge</Button>
            ) : <p className="mt-1 text-xs text-muted">Acknowledged</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
