"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { hashToken, verifyPin } from "@/lib/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createGuestClient, getGuestSession, startGuestSession } from "./session";

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export type VerifyState = { error: string } | null;

const verifyInput = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  secret: z.string().trim().min(1, "Enter your PIN or last name").max(80),
});

export async function verifyGuest(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const parsed = verifyInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check what you entered" };
  const { token, secret } = parsed.data;

  // No identity exists yet, so the token lookup uses the service role.
  const admin = createAdminClient();
  const { data: stay } = await admin
    .from("stays")
    .select("id, status, starts_at, ends_at, pin_hash, guest_last_name, failed_attempts, locked_until, access_version")
    .eq("token_hash", hashToken(token))
    .maybeSingle();

  const now = Date.now();
  if (!stay || stay.status !== "active" || now < Date.parse(stay.starts_at) || now >= Date.parse(stay.ends_at)) {
    return { error: "This link is no longer active. Please ask the front desk." };
  }
  if (stay.locked_until && Date.parse(stay.locked_until) > now) {
    return { error: "Too many tries. Wait 15 minutes or ask the front desk." };
  }

  const ok = /^\d{4}$/.test(secret)
    ? verifyPin(secret, stay.pin_hash)
    : secret.toLocaleLowerCase() === stay.guest_last_name.trim().toLocaleLowerCase();

  if (!ok) {
    const attempts = stay.failed_attempts + 1;
    await admin
      .from("stays")
      .update({
        failed_attempts: attempts >= MAX_ATTEMPTS ? 0 : attempts,
        locked_until: attempts >= MAX_ATTEMPTS ? new Date(now + LOCK_MINUTES * 60_000).toISOString() : null,
      })
      .eq("id", stay.id);
    return { error: `That didn't match. ${Math.max(MAX_ATTEMPTS - attempts, 0) || "No"} tries left.` };
  }

  if (stay.failed_attempts > 0) await admin.from("stays").update({ failed_attempts: 0 }).eq("id", stay.id);
  await startGuestSession(stay.id, stay.access_version, new Date(stay.ends_at));
  redirect("/stay");
}

const placeInput = z.object({
  clientRequestId: z.uuid(),
  items: z.array(z.object({ catalog_item_id: z.uuid(), quantity: z.number().int().min(1).max(20) })).min(1).max(20),
  note: z.string().trim().max(280).optional(),
});

export type PlaceResult = { ok: true; requestId: string } | { ok: false; error: string; retryable: boolean };

const messages: Record<string, string> = {
  rate_limit_room_open: "You already have 3 requests on the way. Please wait for one to arrive.",
  rate_limit_stay_hourly: "You've reached 10 requests this hour. Please call the front desk.",
};

export async function placeRequest(input: z.input<typeof placeInput>): Promise<PlaceResult> {
  const parsed = placeInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Something in your basket isn't right.", retryable: false };
  const session = await getGuestSession();
  if (!session) return { ok: false, error: "Your session ended. Scan the QR code in your room again.", retryable: false };

  const { data, error } = await createGuestClient(session).rpc("guest_place_request", {
    p_client_request_id: parsed.data.clientRequestId,
    p_items: parsed.data.items,
    p_note: parsed.data.note ?? null,
  });
  if (error) {
    if (error.code === "HR429") return { ok: false, error: messages[error.message] ?? error.message, retryable: false };
    if (error.code === "HR401") return { ok: false, error: "Your stay has ended or access was reset.", retryable: false };
    if (error.code === "HR422") return { ok: false, error: "An item is no longer available. Please review your basket.", retryable: false };
    return { ok: false, error: "Connection problem. Retrying…", retryable: true };
  }
  return { ok: true, requestId: data as string };
}

const idInput = z.uuid();

export async function cancelRequest(requestId: string): Promise<{ ok: boolean; error?: string }> {
  const session = await getGuestSession();
  if (!session || !idInput.safeParse(requestId).success) return { ok: false, error: "Session ended" };
  const { error } = await createGuestClient(session).rpc("guest_cancel_request", { p_request_id: requestId });
  return error ? { ok: false, error: "Staff have already started on this one." } : { ok: true };
}

export async function confirmReceived(requestId: string): Promise<{ ok: boolean; error?: string }> {
  const session = await getGuestSession();
  if (!session || !idInput.safeParse(requestId).success) return { ok: false, error: "Session ended" };
  const { error } = await createGuestClient(session).rpc("guest_confirm_received", { p_request_id: requestId });
  return error ? { ok: false, error: "Couldn't confirm. Try again." } : { ok: true };
}
