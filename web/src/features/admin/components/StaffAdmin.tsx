"use client";

import { useActionState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { StatusPill } from "@/components/ui/status-pill";
import { inviteStaff, removeStaff, type InviteResult } from "../staff-actions";

export type Member = { userId: string; name: string; role: "hotel_admin" | "staff"; onDuty: boolean; isMe: boolean };

export function StaffAdmin({ members }: { members: Member[] }) {
  const [state, action, pending] = useActionState<InviteResult | null, FormData>(inviteStaff, null);
  const [removing, start] = useTransition();

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="rounded-lg border border-border bg-surface p-5" aria-labelledby="team-h">
        <h2 id="team-h" className="text-xl">Team</h2>
        <ul className="mt-3 divide-y divide-border">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium text-heading">{m.name}{m.isMe ? " (you)" : ""}</p>
                <p className="text-xs text-muted">{m.role === "hotel_admin" ? "Hotel admin" : "Staff"}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill tone={m.onDuty ? "success" : "neutral"}>{m.onDuty ? "On duty" : "Off duty"}</StatusPill>
                {!m.isMe ? (
                  <Button size="sm" variant="ghost" disabled={removing} onClick={() => start(async () => { await removeStaff(m.userId); })}>Remove</Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <form action={action} className="flex h-fit flex-col gap-3 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-xl">Invite a team member</h2>
        <Field label="Name" name="displayName" required maxLength={80} />
        <Field label="Email" name="email" type="email" required autoComplete="off" />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="role" className="text-sm font-medium text-heading">Role</label>
          <select id="role" name="role" className="h-12 rounded-md border border-border bg-surface px-3 text-heading">
            <option value="staff">Staff — requests and check-in</option>
            <option value="hotel_admin">Hotel admin — also menu, rooms, team</option>
          </select>
        </div>
        {state && !state.ok ? <p role="alert" className="text-sm text-danger">{state.error}</p> : null}
        {state?.ok ? (
          <div role="status" className="rounded-md bg-success-bg p-3 text-sm text-success">
            Login created for <strong>{state.email}</strong>. Temporary password (shown once):
            <code className="mt-1 block font-mono text-base text-heading">{state.tempPassword}</code>
          </div>
        ) : null}
        <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create login"}</Button>
      </form>
    </div>
  );
}
