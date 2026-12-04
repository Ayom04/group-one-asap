import Link from "next/link";
import type { StaffContext } from "./context";

type NavLink = { href: string; label: string };

const groups: { title: string; adminOnly: boolean; links: NavLink[] }[] = [
  { title: "Operations", adminOnly: false, links: [
    { href: "/dashboard", label: "Live requests" },
    { href: "/desk", label: "Front desk" },
  ] },
  { title: "Hotel setup", adminOnly: true, links: [
    { href: "/admin/menu", label: "Guest menu" },
    { href: "/admin/rooms", label: "Rooms" },
    { href: "/admin/staff", label: "Team" },
  ] },
];

const linkClass =
  "block rounded-md px-3 py-2 text-sm font-medium text-paper/80 hover:bg-paper/10 hover:text-paper " +
  "aria-[current=page]:bg-paper/10 aria-[current=page]:text-accent-strong";

/** Staff navigation: fixed left sidebar on laptops, compact top bar on small screens. */
export function StaffNav({ ctx, current }: { ctx: StaffContext; current: string }) {
  const visible = groups.filter((g) => !g.adminOnly || ctx.role === "hotel_admin");

  return (
    <>
      {/* Laptop / desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-ink px-4 py-6 lg:flex" aria-label="Staff navigation">
        <p className="px-3 font-serif text-xl leading-tight text-paper">{ctx.hotelName}</p>
        <nav className="mt-8 flex flex-1 flex-col gap-6">
          {visible.map((g) => (
            <div key={g.title}>
              <p className="mb-2 px-3 text-xs font-medium text-paper/55">{g.title}</p>
              <ul className="flex flex-col gap-0.5">
                {g.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} aria-current={current === l.href ? "page" : undefined} className={linkClass}>
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-paper/15 px-3 pt-4">
          <p className="text-sm font-medium text-paper">{ctx.displayName}</p>
          <p className="text-xs text-paper/60">{ctx.role === "hotel_admin" ? "Hotel admin" : "Staff"}</p>
          <form action="/logout" method="post" className="mt-3">
            <button className="text-sm text-paper/80 underline-offset-4 hover:text-paper hover:underline">Sign out</button>
          </form>
        </div>
      </aside>

      {/* Small screens */}
      <header className="flex flex-wrap items-center justify-between gap-2 bg-ink px-4 py-3 lg:hidden">
        <span className="font-serif text-lg text-paper">{ctx.hotelName}</span>
        <nav className="flex flex-wrap gap-1" aria-label="Staff navigation">
          {visible.flatMap((g) => g.links).map((l) => (
            <Link key={l.href} href={l.href} aria-current={current === l.href ? "page" : undefined} className={linkClass}>
              {l.label}
            </Link>
          ))}
        </nav>
      </header>
    </>
  );
}
