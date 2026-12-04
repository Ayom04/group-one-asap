"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cancelRequest, confirmReceived, placeRequest } from "../actions";
import { formatPrice } from "../format";
import type { GuestRequest, MenuCategory, MenuItem } from "../types";
import { MenuList } from "./MenuList";
import { RequestTracker } from "./RequestTracker";
import { ReviewSheet } from "./ReviewSheet";

type Outbox = { clientRequestId: string; items: { catalog_item_id: string; quantity: number }[]; note?: string; summary: GuestRequest["request_items"] };

const OUTBOX_KEY = "guest-outbox";
const CART_KEY = "guest-cart";

// crypto.randomUUID needs a secure context; plain-http LAN demos don't have one.
function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

type Props = { hotelName: string; roomNumber: string; categories: MenuCategory[]; items: MenuItem[] };

export function GuestHome({ hotelName, roomNumber, categories, items }: Props) {
  const [view, setView] = useState<"menu" | "requests">("menu");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [outbox, setOutbox] = useState<Outbox[]>([]);
  const [requests, setRequests] = useState<GuestRequest[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const sending = useRef(false);

  // Restore cart and unsent requests after a reload or a dropped connection.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore from localStorage after hydration (unavailable on the server)
    setCart(load(CART_KEY, {}));
    const ob = load<Outbox[]>(OUTBOX_KEY, []);
    setOutbox(ob);
    if (ob.length) setView("requests");
  }, []);
  useEffect(() => localStorage.setItem(CART_KEY, JSON.stringify(cart)), [cart]);
  useEffect(() => localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox)), [outbox]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/stay/requests", { cache: "no-store" });
      if (res.status === 401) return setEnded(true);
      if (!res.ok) return;
      const body = (await res.json()) as { requests: GuestRequest[] };
      setRequests(body.requests);
    } catch {
      /* offline: keep last known state */
    }
  }, []);

  // Poll faster while something is moving; pause in background tabs.
  const active = requests.some((r) => !["delivered", "cancelled"].includes(r.status)) || outbox.length > 0;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first poll, then interval
    refresh();
    const id = setInterval(() => document.visibilityState === "visible" && refresh(), active ? 3000 : 10000);
    return () => clearInterval(id);
  }, [refresh, active]);

  // Drain the outbox with backoff. The idempotency key makes retries safe.
  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    let delay = 1500;
    try {
      for (;;) {
        const next = load<Outbox[]>(OUTBOX_KEY, [])[0];
        if (!next) break;
        let result: Awaited<ReturnType<typeof placeRequest>>;
        try {
          result = await placeRequest({ clientRequestId: next.clientRequestId, items: next.items, note: next.note });
        } catch {
          result = { ok: false, error: "Connection problem. Retrying…", retryable: true };
        }
        if (result.ok || !result.retryable) {
          if (!result.ok) setNotice(result.error);
          setOutbox((o) => o.filter((x) => x.clientRequestId !== next.clientRequestId));
          localStorage.setItem(OUTBOX_KEY, JSON.stringify(load<Outbox[]>(OUTBOX_KEY, []).filter((x) => x.clientRequestId !== next.clientRequestId)));
          await refresh();
          continue;
        }
        setNotice("Weak connection — we'll keep trying to send your request.");
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 2, 20000);
      }
    } finally {
      sending.current = false;
    }
  }, [refresh]);

  useEffect(() => {
    if (outbox.length) flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [outbox.length, flush]);

  const lines = useMemo(
    () => items.filter((i) => cart[i.id]).map((item) => ({ item, qty: cart[item.id] })),
    [items, cart],
  );
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + (l.item.price_minor ?? 0) * l.qty, 0);

  function setQty(id: string, qty: number) {
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });
  }

  function send(note: string) {
    const entry: Outbox = {
      clientRequestId: uuid(),
      items: lines.map((l) => ({ catalog_item_id: l.item.id, quantity: l.qty })),
      note: note.trim() || undefined,
      summary: lines.map((l) => ({ item_name: l.item.name, quantity: l.qty })),
    };
    const next = [...outbox, entry];
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(next));
    setOutbox(next);
    setCart({});
    setReviewing(false);
    setNotice(null);
    setView("requests");
  }

  async function onCancel(id: string) {
    const r = await cancelRequest(id);
    if (!r.ok) setNotice(r.error ?? null);
    refresh();
  }
  async function onReceived(id: string) {
    const r = await confirmReceived(id);
    if (!r.ok) setNotice(r.error ?? null);
    refresh();
  }

  if (ended) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-3xl">Your stay has ended</h1>
        <p className="text-muted">Thank you for staying with us. If you&apos;re still in the hotel, ask the front desk for a new code.</p>
      </main>
    );
  }

  const optimistic: GuestRequest[] = outbox.map((o) => ({
    id: o.clientRequestId, status: "new", assigned_runner_type: null, created_at: new Date().toISOString(),
    request_items: o.summary, request_secrets: null, pending: true,
  }));
  const shown = [...optimistic, ...requests];
  const activeCount = shown.filter((r) => !["delivered", "cancelled"].includes(r.status)).length;

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <header className="bg-ink px-4 pb-4 pt-5 text-paper">
        <p className="text-sm text-paper/75">{hotelName}</p>
        <h1 className="font-serif text-3xl text-paper">Room <span className="text-accent-strong">{roomNumber}</span></h1>
      </header>
      <div className="grid grid-cols-2 border-b border-border bg-surface" role="tablist">
        {(["menu", "requests"] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className="h-12 text-sm font-semibold text-muted aria-selected:border-b-2 aria-selected:border-primary aria-selected:text-heading"
          >
            {v === "menu" ? "Menu" : `My requests${activeCount ? ` (${activeCount})` : ""}`}
          </button>
        ))}
      </div>

      {notice ? (
        <p role="status" className="mx-4 mt-3 rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">{notice}</p>
      ) : null}

      <main className="flex-1 px-4 pb-32">
        {view === "menu" ? (
          <MenuList categories={categories} items={items} cart={cart} onChange={setQty} />
        ) : (
          <div className="flex flex-col gap-3 pt-4">
            {shown.length === 0 ? (
              <div className="py-16 text-center">
                <p className="font-serif text-2xl text-heading">Nothing requested yet</p>
                <Button variant="secondary" className="mt-4" onClick={() => setView("menu")}>Browse the menu</Button>
              </div>
            ) : (
              shown.map((r) => <RequestTracker key={r.id} request={r} onCancel={onCancel} onReceived={onReceived} />)
            )}
          </div>
        )}
      </main>

      {view === "menu" && count > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button size="lg" className="w-full justify-between shadow-lg" onClick={() => setReviewing(true)}>
            <span>{count} item{count === 1 ? "" : "s"} · {formatPrice(total)}</span>
            <span>Review</span>
          </Button>
        </div>
      ) : null}

      {reviewing ? <ReviewSheet lines={lines} total={total} onClose={() => setReviewing(false)} onConfirm={send} /> : null}
    </div>
  );
}
