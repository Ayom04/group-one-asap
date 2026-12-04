import { StaffAdmin } from "@/features/admin/components/StaffAdmin";
import { getAdminContext } from "@/features/staff/context";
import { StaffNav } from "@/features/staff/StaffNav";
import { createStaffClient } from "@/lib/supabase/server";

export default async function StaffAdminPage() {
  const ctx = await getAdminContext();
  const supabase = await createStaffClient();
  const { data } = await supabase.from("memberships").select("user_id, display_name, role, on_duty").eq("hotel_id", ctx.hotelId).order("display_name");
  const members = (data ?? []).map((m) => ({ userId: m.user_id, name: m.display_name, role: m.role, onDuty: m.on_duty, isMe: m.user_id === ctx.userId }));
  return (
    <>
      <StaffNav ctx={ctx} current="/admin/staff" />
      <main className="mx-auto max-w-6xl p-4 md:p-6">
        <h1 className="mb-5 text-3xl">Team <span className="text-accent">{members.length}</span></h1>
        <StaffAdmin members={members} />
      </main>
    </>
  );
}
