"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { checkoutStay, resetStayAccess } from "../actions";

export type ActiveStay = { id: string; room: string; lastName: string; endsAt: string; openRequests: number };

export function ActiveStays({ stays }: { stays: ActiveStay[] }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    start(async () => {
      const r = await fn();
      setMessage(r.ok ? success : r.error ?? "Something went wrong.");
      setConfirming(null);
    });
  }

  return (
    <section aria-labelledby="stays-h" className="rounded-lg border border-border bg-surface p-5">
      <div className="flex items-baseline justify-between">
        <h2 id="stays-h" className="text-2xl">In-house guests <span className="text-accent">{stays.length}</span></h2>
        {message ? <p role="status" className="text-sm text-success">{message}</p> : null}
      </div>
      {stays.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No one is checked in. Create a stay above.</p>
      ) : (
        <table className="mt-3 w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr><th className="py-2 font-medium">Room</th><th className="font-medium">Guest</th><th className="font-medium">Checkout</th><th className="font-medium">Open requests</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {stays.map((s) => (
              <tr key={s.id}>
                <td className="py-3 font-serif text-xl text-heading">{s.room}</td>
                <td className="text-heading">{s.lastName}</td>
                <td>{new Date(s.endsAt).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}</td>
                <td>{s.openRequests || "—"}</td>
                <td className="py-2">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" disabled={pending}
                      onClick={() => run(() => resetStayAccess(s.id), `Room ${s.room}: all guest links reset.`)}>
                      Reset access
                    </Button>
                    {confirming === s.id ? (
                      <Button size="sm" variant="danger" disabled={pending}
                        onClick={() => run(() => checkoutStay(s.id), `Room ${s.room} checked out. Guest links no longer work.`)}>
                        Confirm checkout
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" disabled={pending} onClick={() => setConfirming(s.id)}>Check out</Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
