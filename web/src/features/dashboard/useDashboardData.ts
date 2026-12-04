"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/browser";
import type { Alert, QueueRequest, Robot } from "./types";

/** Loads queue, fleet and alerts, and refetches on any realtime change.
 *  A slow poll backs up realtime in case the socket drops. */
export function useDashboardData(hotelId: string) {
  const supabase = getBrowserClient();
  const [requests, setRequests] = useState<QueueRequest[]>([]);
  const [robots, setRobots] = useState<Robot[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [live, setLive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    const [r, b, a] = await Promise.all([
      supabase
        .from("requests")
        .select("id, status, assigned_runner_type, assigned_robot_id, note, created_at, delivered_at, rooms(number), request_items(item_name, quantity)")
        .eq("hotel_id", hotelId)
        .or(`status.not.in.(delivered,cancelled),created_at.gte.${since.toISOString()}`)
        .order("created_at", { ascending: true }),
      supabase
        .from("robots")
        .select("id, name, status, battery, last_seen_at, theft_state, locked, lat, lng, current_request_id, floors(label), zones(name)")
        .eq("hotel_id", hotelId)
        .order("name"),
      supabase
        .from("alerts")
        .select("id, type, status, message, opened_at, robot_id")
        .eq("hotel_id", hotelId)
        .neq("status", "resolved")
        .order("opened_at", { ascending: false }),
    ]);
    if (r.data) setRequests(r.data as unknown as QueueRequest[]);
    if (b.data) setRobots(b.data as unknown as Robot[]);
    if (a.data) setAlerts(a.data as Alert[]);
  }, [supabase, hotelId]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(load, 250);
  }, [load]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; realtime drives later updates
    load();
    const filter = `hotel_id=eq.${hotelId}`;
    const channel = supabase
      .channel(`hotel-${hotelId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "requests", filter }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "robots", filter }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "alerts", filter }, schedule)
      .subscribe((status: string) => setLive(status === "SUBSCRIBED"));
    const poll = setInterval(load, 15000);
    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [supabase, hotelId, load, schedule]);

  return { requests, robots, alerts, live, reload: load, supabase };
}
