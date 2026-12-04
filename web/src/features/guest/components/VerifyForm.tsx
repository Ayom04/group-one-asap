"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { verifyGuest, type VerifyState } from "../actions";

export function VerifyForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(verifyGuest, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <Field label="PIN or last name" name="secret" autoComplete="off" autoCapitalize="none" required maxLength={80} />
      {state?.error ? <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p> : null}
      <Button type="submit" size="lg" disabled={pending}>{pending ? "Checking…" : "Continue"}</Button>
    </form>
  );
}
