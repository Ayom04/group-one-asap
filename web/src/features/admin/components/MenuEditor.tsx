"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { StatusPill } from "@/components/ui/status-pill";
import { createCategory, createItem, updateItem, type ActionResult } from "../menu-actions";

export type EditorItem = { id: string; category_id: string; name: string; price_minor: number | null; active: boolean };
export type EditorCategory = { id: string; name: string };

function ItemRow({ item }: { item: EditorItem }) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(item.price_minor == null ? "" : String(item.price_minor / 100));
  const [active, setActive] = useState(item.active);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const dirty = name !== item.name || price !== (item.price_minor == null ? "" : String(item.price_minor / 100)) || active !== item.active;

  function save(nextActive = active) {
    start(async () => setResult(await updateItem({ id: item.id, name, price, active: nextActive })));
  }

  return (
    <li className="grid grid-cols-[1fr_120px_auto_auto] items-center gap-3 py-3">
      <input aria-label="Item name" value={name} onChange={(e) => setName(e.target.value)}
        className="h-10 rounded-md border border-border bg-surface px-3 text-heading" />
      <div className="flex items-center rounded-md border border-border bg-surface px-2">
        <span className="text-sm text-muted">₦</span>
        <input aria-label={`${item.name} price in naira`} inputMode="decimal" placeholder="Free" value={price}
          onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))}
          className="h-10 w-full bg-transparent px-1 text-heading outline-none" />
      </div>
      <button
        type="button"
        onClick={() => { setActive(!active); save(!active); }}
        disabled={pending}
        className="h-10 rounded-md px-2"
        aria-label={active ? `Mark ${item.name} sold out` : `Put ${item.name} back on the menu`}
      >
        {active ? <StatusPill tone="success">On menu</StatusPill> : <StatusPill tone="danger">Sold out</StatusPill>}
      </button>
      <div className="flex w-24 justify-end">
        {dirty ? <Button size="sm" disabled={pending} onClick={() => save()}>Save</Button>
          : result && !result.ok ? <span className="text-xs text-danger">{result.error}</span>
          : result?.ok ? <span className="text-xs text-success">Saved</span> : null}
      </div>
    </li>
  );
}

function AddItemForm({ categories }: { categories: EditorCategory[] }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(createItem, null);
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
      <h2 className="text-xl">Add an item</h2>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="categoryId" className="text-sm font-medium text-heading">Category</label>
        <select id="categoryId" name="categoryId" className="h-12 rounded-md border border-border bg-surface px-3 text-heading">
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <Field label="Name" name="name" required maxLength={80} />
      <Field label="Description" name="description" maxLength={240} />
      <Field label="Price (₦)" name="price" inputMode="decimal" hint="Leave blank for complimentary items." />
      <Field label="Max per request" name="maxQuantity" type="number" min={1} max={20} defaultValue={4} />
      <label className="flex items-center gap-2 text-sm text-heading">
        <input type="checkbox" name="robotDeliverable" defaultChecked className="h-4 w-4" /> A robot can deliver this
      </label>
      {state ? <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-danger"}`}>{state.ok ? state.message : state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add to menu"}</Button>
    </form>
  );
}

function AddCategoryForm() {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(createCategory, null);
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
      <h2 className="text-xl">Add a category</h2>
      <Field label="Category name" name="name" required maxLength={60} />
      {state ? <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-danger"}`}>{state.ok ? state.message : state.error}</p> : null}
      <Button type="submit" variant="secondary" disabled={pending}>Add category</Button>
    </form>
  );
}

export function MenuEditor({ categories, items }: { categories: EditorCategory[]; items: EditorItem[] }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="flex flex-col gap-5">
        {categories.map((c) => (
          <section key={c.id} className="rounded-lg border border-border bg-surface p-5" aria-labelledby={`cat-${c.id}`}>
            <h2 id={`cat-${c.id}`} className="text-xl">{c.name}</h2>
            <ul className="divide-y divide-border">
              {items.filter((i) => i.category_id === c.id).map((i) => <ItemRow key={i.id} item={i} />)}
            </ul>
          </section>
        ))}
      </div>
      <aside className="flex flex-col gap-5">
        <AddItemForm categories={categories} />
        <AddCategoryForm />
      </aside>
    </div>
  );
}
