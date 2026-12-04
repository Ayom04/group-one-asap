import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { readSignedValue, signJwt, signValue } from "@/lib/crypto";

const COOKIE = "guest_session";

type GuestSession = { stayId: string; v: number; exp: number };

export async function startGuestSession(stayId: string, accessVersion: number, endsAt: Date) {
  // Short-lived: re-scanning the QR (or the PIN) renews it. Capped at checkout.
  const exp = Math.min(endsAt.getTime(), Date.now() + 12 * 3600_000);
  const store = await cookies();
  store.set(COOKIE, signValue({ stayId, v: accessVersion, exp } satisfies GuestSession, env.GUEST_SESSION_SECRET), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(exp),
  });
}

export async function getGuestSession(): Promise<GuestSession | null> {
  const store = await cookies();
  const s = readSignedValue<GuestSession>(store.get(COOKIE)?.value, env.GUEST_SESSION_SECRET);
  if (!s || s.exp < Date.now()) return null;
  return s;
}

export async function endGuestSession() {
  (await cookies()).delete(COOKIE);
}

/**
 * Supabase client acting as this guest. The JWT carries stay_id and
 * access_version; RLS re-checks the stay is live on every query, so checkout
 * cuts access immediately.
 */
export function createGuestClient(s: GuestSession) {
  const jwt = signJwt(
    { role: "anon", app_role: "guest", stay_id: s.stayId, access_version: s.v },
    env.SUPABASE_JWT_SECRET,
    300,
  );
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}
