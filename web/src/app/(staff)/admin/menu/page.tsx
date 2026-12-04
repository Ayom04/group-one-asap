import { MenuEditor } from "@/features/admin/components/MenuEditor";
import { getAdminContext } from "@/features/staff/context";
import { StaffNav } from "@/features/staff/StaffNav";
import { createStaffClient } from "@/lib/supabase/server";

export default async function MenuAdminPage() {
  const ctx = await getAdminContext();
  const supabase = await createStaffClient();
  const [{ data: categories }, { data: items }] = await Promise.all([
    supabase.from("catalog_categories").select("id, name").eq("hotel_id", ctx.hotelId).order("sort_order"),
    supabase.from("catalog_items").select("id, category_id, name, price_minor, active").eq("hotel_id", ctx.hotelId).order("sort_order"),
  ]);
  return (
    <>
      <StaffNav ctx={ctx} current="/admin/menu" />
      <main className="mx-auto max-w-6xl p-4 md:p-6">
        <h1 className="mb-1 text-3xl">Guest menu</h1>
        <p className="mb-5 text-sm text-muted">Changes reach guests&apos; phones on their next refresh. Mark items sold out instead of deleting them.</p>
        <MenuEditor categories={categories ?? []} items={items ?? []} />
      </main>
    </>
  );
}
