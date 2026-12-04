"use client";

import { Button } from "@/components/ui/button";
import { StatusPill, type Tone } from "@/components/ui/status-pill";
import type { QueueRequest, Robot } from "../types";

type Act = (patch: Record<string, unknown>) => void;

const statusLabel: Record<QueueRequest["status"], [Tone, string]> = {
  new: ["neutral", "New"],
  accepted: ["info", "Accepted"],
  loading: ["info", "Loading"],
  en_route: ["info", "En route"],
  arrived: ["warning", "At door"],
  delivered: ["success", "Delivered"],
  cancelled: ["danger", "Cancelled"],
};

function waitBadge(createdAt: string, now: number): [Tone, string] {
  const mins = Math.floor((now - Date.parse(createdAt)) / 60000);
  const label = mins < 1 ? "Just now" : `${mins} min`;
  if (mins > 10) return ["danger", `Waiting ${label}`];
  if (mins > 5) return ["warning", `Waiting ${label}`];
  return ["neutral", label];
}

type Props = { request: QueueRequest; robots: Robot[]; now: number; busy: boolean; act: Act };

export function RequestCard({ request: r, robots, now, busy, act }: Props) {
  const [tone, label] = statusLabel[r.status];
  const [wTone, wLabel] = waitBadge(r.created_at, now);
  const robot = robots.find((b) => b.id === r.assigned_robot_id);
  const freeRobots = robots.filter((b) => b.status === "idle" && !b.locked && b.theft_state === "normal" && (b.battery ?? 0) > 15);

  return (
    <article className="rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-serif text-3xl leading-none text-heading">{r.rooms?.number ?? "—"}</p>
          <p className="mt-1 text-xs text-muted">Room</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <StatusPill tone={tone}>{label}</StatusPill>
          <StatusPill tone={wTone}>{wLabel}</StatusPill>
        </div>
      </div>
      <ul className="mt-3 text-sm text-heading">
        {r.request_items.map((i, k) => <li key={k}>{i.quantity} × {i.item_name}</li>)}
      </ul>
      {r.note ? <p className="mt-2 rounded-sm bg-surface-alt px-2 py-1 text-sm">“{r.note}”</p> : null}
      {r.assigned_runner_type ? (
        <p className="mt-2 text-xs text-muted">{r.assigned_runner_type === "robot" ? `Robot ${robot?.name ?? ""}` : "Human runner"}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {r.status === "new" ? (
          <>
            <Button disabled={busy} onClick={() => act({ status: "accepted" })}>Accept</Button>
            <Button disabled={busy} variant="ghost" onClick={() => act({ status: "cancelled", cancel_reason: "Declined by staff" })}>Decline</Button>
          </>
        ) : null}
        {r.status === "accepted" ? (
          <>
            <Button disabled={busy} variant="secondary" onClick={() => act({ assigned_runner_type: "human", status: "loading" })}>Human runner</Button>
            {freeRobots.map((b) => (
              <Button key={b.id} disabled={busy} onClick={() => act({ assigned_runner_type: "robot", assigned_robot_id: b.id, status: "loading" })}>
                Robot {b.name} · {b.battery}%
              </Button>
            ))}
            {freeRobots.length === 0 ? <p className="self-center text-xs text-muted">No robot free</p> : null}
          </>
        ) : null}
        {r.status === "loading" ? <Button disabled={busy} onClick={() => act({ status: "en_route" })}>Loaded — dispatch</Button> : null}
        {r.status === "en_route" && r.assigned_runner_type === "human" ? (
          <Button disabled={busy} onClick={() => act({ status: "delivered" })}>Mark delivered</Button>
        ) : null}
        {r.status === "en_route" && r.assigned_runner_type === "robot" ? (
          <p className="self-center text-sm text-info">Robot driving to room…</p>
        ) : null}
        {r.status === "arrived" ? (
          <>
            <p className="self-center text-sm text-warning">Waiting for guest PIN</p>
            <Button disabled={busy} variant="secondary" size="sm" onClick={() => act({ status: "delivered" })}>Mark delivered</Button>
          </>
        ) : null}
      </div>
    </article>
  );
}
