"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatPrice } from "../format";
import type { MenuItem } from "../types";

type Props = {
  lines: { item: MenuItem; qty: number }[];
  total: number;
  onClose: () => void;
  onConfirm: (note: string) => void;
};

export function ReviewSheet({ lines, total, onClose, onConfirm }: Props) {
  const [note, setNote] = useState("");
  return (
    <div className="fixed inset-0 z-30 flex items-end bg-ink/40" role="dialog" aria-modal="true" aria-labelledby="review-title">
      <div className="max-h-[85dvh] w-full overflow-y-auto rounded-t-lg bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="review-title" className="text-2xl">Your request</h2>
          <button type="button" onClick={onClose} className="h-11 px-3 text-sm font-medium text-muted">Keep browsing</button>
        </div>
        <ul className="divide-y divide-border">
          {lines.map(({ item, qty }) => (
            <li key={item.id} className="flex justify-between py-3">
              <span className="text-heading">{qty} × {item.name}</span>
              <span className="text-muted">{item.price_minor == null ? "Free" : formatPrice(item.price_minor * qty)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex justify-between border-t border-border pt-3 font-semibold text-heading">
          <span>Charged to your room</span>
          <span>{formatPrice(total)}</span>
        </div>
        <label htmlFor="note" className="mt-5 block text-sm font-medium text-heading">Note for the team (optional)</label>
        <textarea
          id="note"
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 280))}
          rows={2}
          placeholder="e.g. firm pillow, no ice"
          className="mt-1.5 w-full rounded-md border border-border bg-surface p-3 text-base text-heading"
        />
        <Button size="lg" className="mt-4 w-full" onClick={() => onConfirm(note)}>Send request</Button>
      </div>
    </div>
  );
}
