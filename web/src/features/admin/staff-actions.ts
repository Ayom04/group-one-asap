"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminContext } from "@/features/staff/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { createStaffClient } from "@/lib/supabase/server";

export type InviteResult = { ok: true; email: string; tempPassword: string } | { ok: false; error: string };

const input = z.object({
  displayName: z.string().trim().min(1, "Enter their name").max(80),
  email: z.email("Enter a valid email").transform((e) => e.toLowerCase()),
  role: z.enum(["staff", "hotel_admin"]),
});

/**
 * Creates a login with a one-time temporary password shown to the admin once.
 * (Production: switch to an email invite via auth.admin.inviteUserByEmail.)
 */
export async function inviteStaff(_prev: InviteResult | null, formData: FormData): Promise<InviteResult> {
  const parsed = input.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const ctx = await getAdminContext(); // caller must be an admin of this hotel
  const { displayName, email, role } = parsed.data;

  const tempPassword = `${randomBytes(6).toString("base64url")}-${randomBytes(3).toString("hex")}`;
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email, password: tempPassword, email_confirm: true, user_metadata: { display_name: displayName },
  });
  if (error || !data.user) {
    return { ok: false, error: /already/i.test(error?.message ?? "") ? "Someone with that email already has a login." : "Could not create the login." };
  }

  // Membership goes through the admin's own RLS-scoped client.
  const supabase = await createStaffClient();
  const { error: mErr } = await supabase.from("memberships").insert({ hotel_id: ctx.hotelId, user_id: data.user.id, role, display_name: displayName });
  if (mErr) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { ok: false, error: "Could not add them to this hotel." };
  }
  revalidatePath("/admin/staff");
  return { ok: true, email, tempPassword };
}

export async function removeStaff(userId: string): Promise<{ ok: boolean }> {
  if (!z.uuid().safeParse(userId).success) return { ok: false };
  const ctx = await getAdminContext();
  const supabase = await createStaffClient();
  // RLS policy forbids removing yourself.
  const { error } = await supabase.from("memberships").delete().eq("hotel_id", ctx.hotelId).eq("user_id", userId);
  revalidatePath("/admin/staff");
  return { ok: !error };
}
