import { NextResponse } from "next/server";
import { createGuestClient, getGuestSession } from "@/features/guest/session";

// Polled by the guest tracker. Polling (not websockets) survives flaky 3G and
// captive Wi-Fi; responses are tiny.
export async function GET() {
  const session = await getGuestSession();
  if (!session) return NextResponse.json({ error: "session" }, { status: 401 });

  const { data, error } = await createGuestClient(session)
    .from("requests")
    .select("id, status, assigned_runner_type, created_at, en_route_at, arrived_at, delivered_at, request_items(item_name, quantity), request_secrets(compartment_pin)")
    .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString())
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  return NextResponse.json({ requests: data }, { headers: { "Cache-Control": "no-store" } });
}
