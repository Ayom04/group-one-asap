import { redirect } from "next/navigation";
import { GuestHome } from "@/features/guest/components/GuestHome";
import { createGuestClient, getGuestSession } from "@/features/guest/session";

export default async function StayPage() {
  const session = await getGuestSession();
  if (!session) redirect("/stay/ended");
  const db = createGuestClient(session);

  const [hotel, room, categories, items] = await Promise.all([
    db.from("hotels").select("name").maybeSingle(),
    db.from("rooms").select("number").maybeSingle(),
    db.from("catalog_categories").select("id, name").order("sort_order"),
    db.from("catalog_items").select("id, category_id, name, description, price_minor, max_quantity").order("sort_order"),
  ]);
  if (!hotel.data || !room.data) redirect("/stay/ended");

  return (
    <GuestHome
      hotelName={hotel.data.name}
      roomNumber={room.data.number}
      categories={categories.data ?? []}
      items={items.data ?? []}
    />
  );
}
