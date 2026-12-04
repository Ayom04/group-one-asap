import type { QueueRequest } from "../types";

export function StatsBar({ requests }: { requests: QueueRequest[] }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todays = requests.filter((r) => Date.parse(r.created_at) >= today.getTime());
  const delivered = todays.filter((r) => r.delivered_at);
  const avg = delivered.length
    ? Math.round(delivered.reduce((s, r) => s + (Date.parse(r.delivered_at!) - Date.parse(r.created_at)), 0) / delivered.length / 60000)
    : null;
  const byHour = new Map<number, number>();
  todays.forEach((r) => { const h = new Date(r.created_at).getHours(); byHour.set(h, (byHour.get(h) ?? 0) + 1); });
  const busiest = [...byHour.entries()].sort((a, b) => b[1] - a[1])[0];

  const stats = [
    { label: "Requests today", value: String(todays.length) },
    { label: "Avg. delivery", value: avg == null ? "—" : `${avg} min` },
    { label: "Busiest hour", value: busiest ? `${String(busiest[0]).padStart(2, "0")}:00` : "—" },
  ];
  return (
    <dl className="grid grid-cols-3 gap-3">
      {stats.map((s) => (
        <div key={s.label} className="rounded-lg bg-surface-alt p-4">
          <dt className="text-xs text-muted">{s.label}</dt>
          <dd className="font-serif text-3xl text-heading">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}
