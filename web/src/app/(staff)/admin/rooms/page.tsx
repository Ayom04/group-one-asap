import { RoomsAdmin } from "@/features/admin/components/RoomsAdmin";
import { getAdminContext } from "@/features/staff/context";
import { StaffNav } from "@/features/staff/StaffNav";
import { createStaffClient } from "@/lib/supabase/server";

export default async function RoomsAdminPage() {
  const ctx = await getAdminContext();
  const supabase = await createStaffClient();
  const { data } = await supabase.from("rooms").select("id, number, active, floors(label, level)").eq("hotel_id", ctx.hotelId).order("number");
  const rooms = (data ?? []).map((r) => {
    const f = r.floors as unknown as { label: string; level: number };
    return { id: r.id, number: r.number, active: r.active, floor: f.label, level: f.level };
  });
  return (
    <>
      <StaffNav ctx={ctx} current="/admin/rooms" />
      <main className="mx-auto max-w-6xl p-4 md:p-6">
        <h1 className="mb-1 text-3xl">Rooms <span className="text-accent">{rooms.length}</span></h1>
        <p className="mb-5 text-sm text-muted">Tap a room to take it out of service. Onboarding a hotel is data, not a deploy.</p>
        <RoomsAdmin rooms={rooms} />
      </main>
    </>
  );
}
