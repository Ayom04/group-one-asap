"use client";

import { formatPrice } from "../format";
import type { MenuCategory, MenuItem } from "../types";

type Props = {
  categories: MenuCategory[];
  items: MenuItem[];
  cart: Record<string, number>;
  onChange: (itemId: string, qty: number) => void;
};

export function MenuList({ categories, items, cart, onChange }: Props) {
  return (
    <div>
      <nav aria-label="Menu categories" className="sticky top-0 z-10 -mx-4 flex gap-2 overflow-x-auto border-b border-border bg-bg px-4 py-3">
        {categories.map((c) => (
          <a key={c.id} href={`#cat-${c.id}`} className="shrink-0 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-heading">
            {c.name}
          </a>
        ))}
      </nav>
      {categories.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-16 pt-6" aria-labelledby={`h-${c.id}`}>
          <h2 id={`h-${c.id}`} className="mb-2 text-xl">{c.name}</h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {items.filter((i) => i.category_id === c.id).map((item) => {
              const qty = cart[item.id] ?? 0;
              return (
                <li key={item.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-heading">{item.name}</p>
                    {item.description ? <p className="text-sm text-muted">{item.description}</p> : null}
                    <p className={`mt-1 text-sm font-semibold ${item.price_minor == null ? "text-success" : "text-accent"}`}>
                      {formatPrice(item.price_minor)}
                    </p>
                  </div>
                  {qty === 0 ? (
                    <button
                      type="button"
                      onClick={() => onChange(item.id, 1)}
                      className="h-11 shrink-0 rounded-md border border-border px-4 text-sm font-semibold text-heading hover:bg-surface-alt"
                      aria-label={`Add ${item.name}`}
                    >
                      Add
                    </button>
                  ) : (
                    <div className="flex shrink-0 items-center rounded-md border border-border" role="group" aria-label={`${item.name} quantity`}>
                      <button type="button" className="h-11 w-11 text-lg text-heading" onClick={() => onChange(item.id, qty - 1)} aria-label={`Remove one ${item.name}`}>−</button>
                      <span className="w-6 text-center font-semibold text-heading" aria-live="polite">{qty}</span>
                      <button
                        type="button"
                        className="h-11 w-11 text-lg text-heading disabled:opacity-40"
                        onClick={() => onChange(item.id, qty + 1)}
                        disabled={qty >= item.max_quantity}
                        aria-label={`Add one more ${item.name}`}
                      >+</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
