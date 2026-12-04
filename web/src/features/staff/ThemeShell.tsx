"use client";

import { useEffect, useState } from "react";

const KEY = "staff-theme";

/** Light/dark theme for staff screens, toggled from the top-right corner and remembered per device. */
export function ThemeShell({ children }: { children: React.ReactNode }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved preference after hydration
    setDark(localStorage.getItem(KEY) === "dark");
  }, []);

  function toggle() {
    setDark((d) => {
      localStorage.setItem(KEY, d ? "light" : "dark");
      return !d;
    });
  }

  return (
    <div data-theme={dark ? "night" : undefined} className="min-h-dvh bg-bg text-text">
      <div className="flex justify-end px-4 pt-4 md:px-6">
        <button
          type="button"
          onClick={toggle}
          aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
          title={dark ? "Light mode" : "Dark mode"}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-heading hover:bg-surface-alt"
        >
          {dark ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
            </svg>
          )}
        </button>
      </div>
      {children}
    </div>
  );
}
