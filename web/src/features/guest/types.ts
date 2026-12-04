export type MenuItem = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  price_minor: number | null;
  max_quantity: number;
};
export type MenuCategory = { id: string; name: string };

export type RequestStatus = "new" | "accepted" | "loading" | "en_route" | "arrived" | "delivered" | "cancelled";

export type GuestRequest = {
  id: string;
  status: RequestStatus;
  assigned_runner_type: "human" | "robot" | null;
  created_at: string;
  request_items: { item_name: string; quantity: number }[];
  request_secrets: { compartment_pin: string } | { compartment_pin: string }[] | null;
  /** Client-only: optimistic request still being sent. */
  pending?: boolean;
};
