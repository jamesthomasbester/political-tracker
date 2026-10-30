"use client";

import { useEffect, useState } from "react";

type Theme = "system" | "light" | "dark";
const KEY = "theme";
const OPTIONS: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * Runs in <head> before first paint so a saved choice never flashes the other
 * theme. "system" (or nothing saved) leaves the OS/browser setting in charge.
 */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

const CHANGED = "themechange";

function apply(theme: Theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage can be unavailable (private mode, blocked site data); the choice still applies to this page.
  }
  // Keep any other switch on the page (header and footer) showing the same choice.
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: theme }));
}

/**
 * Light / Dark / System switch. The saved choice is per browser. `name` keeps each
 * copy's radio buttons a separate group (the header and footer both have one).
 */
export function ThemeToggle({ name = "theme", className = "" }: { name?: string; className?: string }) {
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    const current = document.documentElement.dataset.theme;
    setTheme(current === "light" || current === "dark" ? current : "system");
    const sync = (e: Event) => setTheme((e as CustomEvent<Theme>).detail);
    window.addEventListener(CHANGED, sync);
    return () => window.removeEventListener(CHANGED, sync);
  }, []);

  return (
    <fieldset className={`flex shrink-0 items-center gap-2 ${className}`}>
      <legend className="sr-only">Colour theme</legend>
      <span className="text-sm text-ink-2" aria-hidden>
        Theme
      </span>
      <div className="inline-flex rounded-md border border-axis p-0.5">
        {OPTIONS.map((o) => (
          <label
            key={o.value}
            className={`flex min-h-8 cursor-pointer items-center rounded-sm px-2.5 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--focus)] ${
              theme === o.value ? "bg-accent font-semibold text-accent-ink" : "text-ink-2 hover:text-ink"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={theme === o.value}
              onChange={() => {
                setTheme(o.value);
                apply(o.value);
              }}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
