"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { z } from "zod";
import { hashPin, hashToken, newPin, newStayToken } from "@/lib/crypto";
import { createStaffClient } from "@/lib/supabase/server";

const input = z.object({
  roomId: z.uuid(),
  lastName: z.string().trim().min(1, "Enter the guest's last name").max(80),
  nights: z.coerce.number().int().min(1).max(60),
});

export type CheckInResult =
  | { ok: true; roomNumber: string; lastName: string; pin: string; url: string; qrSvg: string; endsAt: string }
  | { ok: false; error: string };

export async function createStay(_prev: CheckInResult | null, formData: FormData): Promise<CheckInResult> {
  const parsed = input.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { roomId, lastName, nights } = parsed.data;

  const token = newStayToken();
  const pin = newPin();
  const startsAt = new Date(Date.now() - 5 * 60_000);
  // Checkout at 12:00 Lagos time (UTC+1) after the last night.
  const endsAt = new Date();
  endsAt.setUTCDate(endsAt.getUTCDate() + nights);
  endsAt.setUTCHours(11, 0, 0, 0);

  const supabase = await createStaffClient();
  const { error } = await supabase.rpc("front_desk_create_stay", {
    p_room_id: roomId,
    p_guest_last_name: lastName,
    p_pin_hash: hashPin(pin),
    p_token_hash: hashToken(token),
    p_starts_at: startsAt.toISOString(),
    p_ends_at: endsAt.toISOString(),
  });
  if (error) return { ok: false, error: "Could not create the stay. Check the room and try again." };
  revalidatePath("/desk");

  const { data: room } = await supabase.from("rooms").select("number").eq("id", roomId).single();

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  const url = `${proto}://${host}/g/${token}`;
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#14302A", light: "#FFFDF8" } });

  return { ok: true, roomNumber: room?.number ?? "", lastName, pin, url, qrSvg, endsAt: endsAt.toISOString() };
}

const stayId = z.uuid();

/** Check out: RLS-scoped update; the DB trigger bumps access_version so every saved guest link dies. */
export async function checkoutStay(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!stayId.safeParse(id).success) return { ok: false, error: "Invalid stay" };
  const supabase = await createStaffClient();
  const { error, count } = await supabase
    .from("stays")
    .update({ status: "checked_out" }, { count: "exact" })
    .eq("id", id)
    .eq("status", "active");
  revalidatePath("/desk");
  return error || !count ? { ok: false, error: "Could not check out this stay." } : { ok: true };
}

/** Lost phone / shared link: invalidate every guest session for the stay. */
export async function resetStayAccess(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!stayId.safeParse(id).success) return { ok: false, error: "Invalid stay" };
  const supabase = await createStaffClient();
  const { data } = await supabase.from("stays").select("access_version").eq("id", id).single();
  if (!data) return { ok: false, error: "Stay not found" };
  const { error } = await supabase.from("stays").update({ access_version: data.access_version + 1 }).eq("id", id);
  revalidatePath("/desk");
  return error ? { ok: false, error: "Could not reset access." } : { ok: true };
}
