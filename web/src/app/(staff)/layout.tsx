import { ThemeShell } from "@/features/staff/ThemeShell";

/** Leaves room for the fixed staff sidebar on large screens; hosts the light/dark toggle. */
export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:pl-60">
      <ThemeShell>{children}</ThemeShell>
    </div>
  );
}
