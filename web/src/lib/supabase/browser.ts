"use client";
import { createBrowserClient } from "@supabase/ssr";

let client: ReturnType<typeof createBrowserClient> | undefined;

/**
 * When the configured Supabase URL is loopback (local dev) but the page was
 * opened from another device (tablet/phone on the LAN), point at the same host
 * the page came from; otherwise 127.0.0.1 would mean the tablet itself.
 */
function supabaseUrl(): string {
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  const loopback = ["127.0.0.1", "localhost", "0.0.0.0"];
  if (loopback.includes(url.hostname) && !loopback.includes(window.location.hostname)) {
    url.hostname = window.location.hostname;
  }
  return url.origin;
}

export function getBrowserClient() {
  client ??= createBrowserClient(supabaseUrl(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  return client;
}
