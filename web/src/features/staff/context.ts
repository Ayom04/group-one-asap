import { redirect } from "next/navigation";
import { createStaffClient } from "@/lib/supabase/server";

export type StaffContext = {
  userId: string;
  hotelId: string;
  hotelName: string;
  role: "hotel_admin" | "staff";
  displayName: string;
};

/** Resolves the signed-in staff member and their hotel, or sends them to /login. */
export async function getStaffContext(): Promise<StaffContext> {
  const supabase = await createStaffClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data } = await supabase
    .from("memberships")
    .select("hotel_id, role, display_name, hotels(name)")
    .eq("user_id", auth.user.id)
    .limit(1)
    .maybeSingle();
  if (!data) redirect("/login?error=no-hotel");

  const hotel = data.hotels as unknown as { name: string } | null;
  return {
    userId: auth.user.id,
    hotelId: data.hotel_id,
    hotelName: hotel?.name ?? "Your hotel",
    role: data.role,
    displayName: data.display_name,
  };
}

/** Same as getStaffContext, but only hotel admins get through. */
export async function getAdminContext(): Promise<StaffContext> {
  const ctx = await getStaffContext();
  if (ctx.role !== "hotel_admin") redirect("/dashboard");
  return ctx;
}
