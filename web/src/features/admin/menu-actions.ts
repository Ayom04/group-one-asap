"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminContext } from "@/features/staff/context";
import { createStaffClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

// Naira in the UI, kobo in the DB. Blank = complimentary.
const naira = z
  .union([z.literal(""), z.coerce.number().min(0).max(10_000_000)])
  .transform((v) => (v === "" ? null : Math.round(v * 100)));

const updateInput = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(80),
  price: naira,
  active: z.boolean(),
});

export async function updateItem(input: z.input<typeof updateInput>): Promise<ActionResult> {
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the name and price." };
  await getAdminContext();
  const supabase = await createStaffClient();
  const { error } = await supabase
    .from("catalog_items")
    .update({ name: parsed.data.name, price_minor: parsed.data.price, active: parsed.data.active })
    .eq("id", parsed.data.id);
  revalidatePath("/admin/menu");
  return error ? { ok: false, error: "Could not save. Only hotel admins can edit the menu." } : { ok: true, message: `Saved ${parsed.data.name}.` };
}

const createInput = z.object({
  categoryId: z.uuid(),
  name: z.string().trim().min(1, "Name the item").max(80),
  description: z.string().trim().max(240).optional().transform((v) => v || null),
  price: naira,
  maxQuantity: z.coerce.number().int().min(1).max(20),
  robotDeliverable: z.preprocess((v) => v === "on", z.boolean()),
});

export async function createItem(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = createInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const ctx = await getAdminContext();
  const supabase = await createStaffClient();
  const d = parsed.data;
  const { error } = await supabase.from("catalog_items").insert({
    hotel_id: ctx.hotelId, category_id: d.categoryId, name: d.name, description: d.description,
    price_minor: d.price, max_quantity: d.maxQuantity, robot_deliverable: d.robotDeliverable, sort_order: 99,
  });
  revalidatePath("/admin/menu");
  return error ? { ok: false, error: "Could not add the item." } : { ok: true, message: `${d.name} is on the menu.` };
}

const categoryInput = z.object({ name: z.string().trim().min(1, "Name the category").max(60) });

export async function createCategory(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = categoryInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the name." };
  const ctx = await getAdminContext();
  const supabase = await createStaffClient();
  const { error } = await supabase.from("catalog_categories").insert({ hotel_id: ctx.hotelId, name: parsed.data.name, sort_order: 50 });
  revalidatePath("/admin/menu");
  return error
    ? { ok: false, error: error.code === "23505" ? "That category already exists." : "Could not add the category." }
    : { ok: true, message: `Added ${parsed.data.name}.` };
}
