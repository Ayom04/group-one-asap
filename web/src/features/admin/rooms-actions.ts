"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminContext } from "@/features/staff/context";
import { createStaffClient } from "@/lib/supabase/server";
import type { ActionResult } from "./menu-actions";

const row = z.object({
  number: z.string().trim().regex(/^[A-Za-z0-9-]{1,10}$/, "Room numbers are letters, digits or dashes (max 10)"),
  floor: z.coerce.number().int().min(-5).max(200),
});

/** Parses "room,floor" lines. Accepts an optional header row and ; or tab separators. */
export async function parseRoomsCsv(csv: string) {
  const rows: z.infer<typeof row>[] = [];
  const errors: string[] = [];
  csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
    const [number, floor] = line.split(/[,;\t]/).map((c) => c.trim());
    if (i === 0 && /room/i.test(number ?? "")) return; // header
    const parsed = row.safeParse({ number, floor });
    if (parsed.success) rows.push(parsed.data);
    else errors.push(`Line ${i + 1}: ${parsed.error.issues[0]?.message ?? "invalid"}`);
  });
  return { rows, errors };
}

export async function importRooms(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const csv = String(formData.get("csv") ?? "");
  if (csv.length > 50_000) return { ok: false, error: "That file is too large (max ~2,000 rooms)." };
  const { rows, errors } = await parseRoomsCsv(csv);
  if (errors.length) return { ok: false, error: errors.slice(0, 3).join(" · ") };
  if (!rows.length) return { ok: false, error: "Paste at least one line like: 101,1" };

  const ctx = await getAdminContext();
  const supabase = await createStaffClient();

  // Create any floors that don't exist yet.
  const levels = [...new Set(rows.map((r) => r.floor))];
  const { data: existing } = await supabase.from("floors").select("id, level").eq("hotel_id", ctx.hotelId);
  const missing = levels.filter((l) => !(existing ?? []).some((f) => f.level === l));
  if (missing.length) {
    const { error } = await supabase.from("floors").insert(
      missing.map((level) => ({ hotel_id: ctx.hotelId, level, label: level === 1 ? "Ground floor" : `Floor ${level}` })),
    );
    if (error) return { ok: false, error: "Could not create floors." };
  }
  const { data: floors } = await supabase.from("floors").select("id, level").eq("hotel_id", ctx.hotelId);
  const floorId = new Map((floors ?? []).map((f) => [f.level, f.id]));

  const { error } = await supabase.from("rooms").upsert(
    rows.map((r) => ({ hotel_id: ctx.hotelId, number: r.number, floor_id: floorId.get(r.floor)!, active: true })),
    { onConflict: "hotel_id,number" },
  );
  revalidatePath("/admin/rooms");
  revalidatePath("/desk");
  if (error) return { ok: false, error: "Could not import rooms." };
  return { ok: true, message: `Imported ${rows.length} room${rows.length === 1 ? "" : "s"}${missing.length ? `, created ${missing.length} floor(s)` : ""}.` };
}

export async function setRoomActive(id: string, active: boolean): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid room" };
  await getAdminContext();
  const supabase = await createStaffClient();
  const { error } = await supabase.from("rooms").update({ active }).eq("id", id);
  revalidatePath("/admin/rooms");
  return error ? { ok: false, error: "Could not update the room." } : { ok: true, message: "Saved" };
}
