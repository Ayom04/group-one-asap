"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { createStay, type CheckInResult } from "../actions";

type Room = { id: string; number: string; occupied: boolean };

export function CheckInPanel({ rooms }: { rooms: Room[] }) {
  const [state, action, pending] = useActionState<CheckInResult | null, FormData>(createStay, null);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
      <form action={action} className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-2xl">New check-in</h2>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="roomId" className="text-sm font-medium text-heading">Room</label>
          <select id="roomId" name="roomId" required className="h-12 rounded-md border border-border bg-surface px-3 text-base text-heading">
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.number}{r.occupied ? " — occupied (replaces current stay)" : ""}
              </option>
            ))}
          </select>
        </div>
        <Field label="Guest last name" name="lastName" autoComplete="off" required maxLength={80} />
        <Field label="Nights" name="nights" type="number" inputMode="numeric" min={1} max={60} defaultValue={2} required />
        {state && !state.ok ? <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p> : null}
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Creating…" : "Create stay and QR"}</Button>
      </form>

      <section aria-live="polite" className="rounded-lg border border-border bg-surface-alt p-5">
        {state?.ok ? (
          <div className="flex flex-col items-center gap-4 text-center print:gap-2">
            <p className="text-sm text-muted">Room {state.roomNumber} · {state.lastName}</p>
            <div className="w-56 rounded-md bg-surface p-3" dangerouslySetInnerHTML={{ __html: state.qrSvg }} aria-label="Check-in QR code" role="img" />
            <div>
              <p className="text-sm text-muted">Guest PIN</p>
              <p className="font-serif text-6xl tracking-[0.2em] text-heading">{state.pin}</p>
            </div>
            <p className="max-w-sm text-sm">Scan with any phone camera, on Wi-Fi or mobile data. Enter the PIN or your last name. Works until checkout.</p>
            <a href={state.url} target="_blank" rel="noreferrer" className="break-all text-xs text-accent underline">{state.url}</a>
            <Button variant="secondary" onClick={() => window.print()} type="button">Print card</Button>
          </div>
        ) : (
          <div className="flex h-full min-h-64 flex-col items-center justify-center gap-2 text-center">
            <p className="font-serif text-2xl text-heading">The QR card appears here</p>
            <p className="text-sm text-muted">Shown once. The PIN is not stored in a readable form.</p>
          </div>
        )}
      </section>
    </div>
  );
}
