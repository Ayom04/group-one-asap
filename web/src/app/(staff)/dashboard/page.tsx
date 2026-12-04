import { Dashboard } from "@/features/dashboard/components/Dashboard";
import { getStaffContext } from "@/features/staff/context";
import { StaffNav } from "@/features/staff/StaffNav";

export default async function DashboardPage() {
  const ctx = await getStaffContext();
  return (
    <>
      <StaffNav ctx={ctx} current="/dashboard" />
      <Dashboard hotelId={ctx.hotelId} isAdmin={ctx.role === "hotel_admin"} />
    </>
  );
}
