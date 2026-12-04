import { ActiveStays } from "@/features/front-desk/components/ActiveStays";
import { CheckInPanel } from "@/features/front-desk/components/CheckInPanel";
import { getStaffContext } from "@/features/staff/context";
import { StaffNav } from "@/features/staff/StaffNav";
import { createStaffClient } from "@/lib/supabase/server";

export default async function DeskPage() {
  const ctx = await getStaffContext();
  const supabase = await createStaffClient();
  const [{ data: rooms }, { data: stays }, { data: open }] = await Promise.all([
    supabase.from("rooms").select("id, number").eq("hotel_id", ctx.hotelId).eq("active", true).order("number"),
    supabase.from("stays").select("id, room_id, guest_last_name, ends_at, rooms(number)").eq("hotel_id", ctx.hotelId).eq("status", "active").order("created_at", { ascending: false }),
    supabase.from("requests").select("stay_id").eq("hotel_id", ctx.hotelId).not("status", "in", "(delivered,cancelled)"),
  ]);
  const occupied = new Set((stays ?? []).map((s) => s.room_id));
  const openByStay = new Map<string, number>();
  (open ?? []).forEach((r) => openByStay.set(r.stay_id, (openByStay.get(r.stay_id) ?? 0) + 1));

  return (
    <>
      <StaffNav ctx={ctx} current="/desk" />
      <main className="mx-auto flex max-w-6xl flex-col gap-6 p-4 md:p-6">
        <CheckInPanel rooms={(rooms ?? []).map((r) => ({ ...r, occupied: occupied.has(r.id) }))} />
        <ActiveStays
          stays={(stays ?? []).map((s) => ({
            id: s.id,
            room: (s.rooms as unknown as { number: string } | null)?.number ?? "—",
            lastName: s.guest_last_name,
            endsAt: s.ends_at,
            openRequests: openByStay.get(s.id) ?? 0,
          }))}
        />
      </main>
    </>
  );
}
