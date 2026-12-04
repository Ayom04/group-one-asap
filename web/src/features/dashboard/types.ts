import type { RequestStatus } from "@/features/guest/types";

export type QueueRequest = {
  id: string;
  status: RequestStatus;
  assigned_runner_type: "human" | "robot" | null;
  assigned_robot_id: string | null;
  note: string | null;
  created_at: string;
  delivered_at: string | null;
  rooms: { number: string } | null;
  request_items: { item_name: string; quantity: number }[];
};

export type Robot = {
  id: string;
  name: string;
  status: "offline" | "idle" | "busy" | "charging" | "stuck" | "error" | "locked";
  battery: number | null;
  last_seen_at: string | null;
  theft_state: "normal" | "suspected" | "theft" | "recovered";
  locked: boolean;
  lat: number | null;
  lng: number | null;
  current_request_id: string | null;
  floors: { label: string } | null;
  zones: { name: string } | null;
};

export type Alert = {
  id: string;
  type: "theft" | "offline" | "stuck" | "low_battery" | "tamper";
  status: "open" | "acknowledged" | "resolved";
  message: string;
  opened_at: string;
  robot_id: string | null;
};
