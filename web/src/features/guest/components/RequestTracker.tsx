"use client";

import { Button } from "@/components/ui/button";
import { StatusPill, type Tone } from "@/components/ui/status-pill";
import type { GuestRequest, RequestStatus } from "../types";

const steps: { status: RequestStatus; label: string }[] = [
  { status: "new", label: "Received" },
  { status: "accepted", label: "Accepted" },
  { status: "loading", label: "Being prepared" },
  { status: "en_route", label: "On the way" },
  { status: "arrived", label: "At your door" },
  { status: "delivered", label: "Delivered" },
];

const pill: Record<RequestStatus, { tone: Tone; label: string }> = {
  new: { tone: "neutral", label: "Received" },
  accepted: { tone: "info", label: "Accepted" },
  loading: { tone: "info", label: "Being prepared" },
  en_route: { tone: "info", label: "On the way" },
  arrived: { tone: "warning", label: "At your door" },
  delivered: { tone: "success", label: "Delivered" },
  cancelled: { tone: "danger", label: "Cancelled" },
};

function pinOf(r: GuestRequest): string | null {
  const s = Array.isArray(r.request_secrets) ? r.request_secrets[0] : r.request_secrets;
  return s?.compartment_pin ?? null;
}

type Props = {
  request: GuestRequest;
  onCancel: (id: string) => void;
  onReceived: (id: string) => void;
};

export function RequestTracker({ request: r, onCancel, onReceived }: Props) {
  const idx = steps.findIndex((s) => s.status === r.status);
  const pin = pinOf(r);
  const robot = r.assigned_runner_type === "robot";
  const summary = r.request_items.map((i) => `${i.quantity} × ${i.item_name}`).join(", ");

  return (
    <article className="overflow-hidden rounded-lg border border-border bg-surface">
      {r.status === "arrived" && robot ? (
        <div className="bg-ink p-5 text-paper">
          <p className="font-serif text-2xl">Your robot has arrived</p>
          <p className="mt-3 text-sm text-paper/80">Type this PIN on the robot to open it</p>
          <p className="font-serif text-6xl tracking-[0.25em] text-accent-strong" aria-label={`PIN ${pin?.split("").join(" ")}`}>
            {pin ?? "····"}
          </p>
          <Button variant="secondary" size="lg" className="mt-4 w-full" onClick={() => onReceived(r.id)}>
            I&apos;ve collected my items
          </Button>
        </div>
      ) : null}
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-sm text-heading">{summary || "Your request"}</p>
          <StatusPill tone={r.pending ? "neutral" : pill[r.status].tone}>{r.pending ? "Sending…" : pill[r.status].label}</StatusPill>
        </div>
        {r.status !== "cancelled" ? (
          <ol className="mt-4 grid grid-cols-6 gap-1" aria-label="Progress">
            {steps.map((s, i) => (
              <li key={s.status} className="flex flex-col gap-1.5">
                <span className={`h-1.5 rounded-full ${!r.pending && i <= idx ? "bg-primary" : "bg-border"}`} />
                <span className={`text-[11px] leading-tight ${i === idx ? "font-semibold text-heading" : "text-muted"}`}>{s.label}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {r.status === "en_route" ? (
          <p className="mt-3 text-sm text-info">{robot ? "Your robot is on its way up." : "A team member is on the way."}</p>
        ) : null}
        {r.status === "arrived" && !robot ? <p className="mt-3 text-sm text-warning">We&apos;re at your door.</p> : null}
        {r.status === "new" && !r.pending ? (
          <button type="button" onClick={() => onCancel(r.id)} className="mt-3 h-10 text-sm font-medium text-danger underline">
            Cancel request
          </button>
        ) : null}
      </div>
    </article>
  );
}
