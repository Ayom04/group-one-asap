"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { getBrowserClient } from "@/lib/supabase/browser";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await getBrowserClient().auth.signInWithPassword({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setPending(false);
    if (error) return setError("Email or password is wrong.");
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <main className="grid min-h-dvh md:grid-cols-2">
      <section className="hidden flex-col justify-end bg-ink p-10 md:flex">
        <p className="font-serif text-5xl leading-tight text-paper">Every room,<br />answered in minutes.</p>
        <p className="mt-4 max-w-sm text-paper/75">Guest requests, front desk check-in and the robot fleet on one screen.</p>
      </section>
      <section className="flex items-center justify-center p-6">
        <form onSubmit={onSubmit} className="flex w-full max-w-sm flex-col gap-4">
          <h1 className="text-3xl">Staff sign in</h1>
          <Field label="Email" name="email" type="email" autoComplete="username" required />
          <Field label="Password" name="password" type="password" autoComplete="current-password" required />
          {error ? <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p> : null}
          <Button type="submit" size="lg" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
        </form>
      </section>
    </main>
  );
}
