"use client";

import { useActionState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "../menu-actions";
import { importRooms, setRoomActive } from "../rooms-actions";

export type AdminRoom = { id: string; number: string; active: boolean; floor: string; level: number };

export function RoomsAdmin({ rooms }: { rooms: AdminRoom[] }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(importRooms, null);
  const [toggling, start] = useTransition();
  const floors = [...new Map(rooms.map((r) => [r.level, r.floor])).entries()].sort((a, b) => a[0] - b[0]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-5">
        {floors.map(([level, label]) => (
          <section key={level} className="rounded-lg border border-border bg-surface p-5" aria-labelledby={`floor-${level}`}>
            <h2 id={`floor-${level}`} className="text-xl">{label}</h2>
            <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
              {rooms.filter((r) => r.level === level).map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    disabled={toggling}
                    onClick={() => start(async () => { await setRoomActive(r.id, !r.active); })}
                    className={`w-full rounded-md border p-2 text-left ${r.active ? "border-border bg-surface-alt" : "border-dashed border-border bg-surface opacity-60"}`}
                    aria-label={`Room ${r.number}, ${r.active ? "in service. Take out of service" : "out of service. Put back in service"}`}
                  >
                    <span className="block font-serif text-xl text-heading">{r.number}</span>
                    <span className={`text-xs ${r.active ? "text-success" : "text-danger"}`}>{r.active ? "In service" : "Out of service"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <form action={action} className="flex h-fit flex-col gap-3 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-xl">Import rooms</h2>
        <p className="text-sm text-muted">Paste a CSV with one room per line: <code>room,floor</code>. Existing rooms are updated, new floors are created.</p>
        <label htmlFor="csv" className="text-sm font-medium text-heading">CSV</label>
        <textarea id="csv" name="csv" rows={10} required placeholder={"room,floor\n401,4\n402,4\n403,4"}
          className="rounded-md border border-border bg-surface p-3 font-mono text-sm text-heading" />
        {state ? <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-danger"}`}>{state.ok ? state.message : state.error}</p> : null}
        <Button type="submit" disabled={pending}>{pending ? "Importing…" : "Import rooms"}</Button>
      </form>
    </div>
  );
}
