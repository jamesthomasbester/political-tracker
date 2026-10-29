"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Page-level tabs; the active one is whichever href matches the current path.
 * Tabs wrap onto a second line on narrow screens rather than scrolling, and the
 * selected underline sits inside each tab's own box, so nothing overflows.
 */
export function Tabs({ tabs, label = "Sections" }: { tabs: { href: string; label: string }[]; label?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="border-b border-rule">
      <ul className="flex flex-wrap gap-x-6">
        {tabs.map((t) => {
          const active = pathname === t.href;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center border-b-[3px] whitespace-nowrap ${
                  active ? "border-accent font-semibold text-ink" : "border-transparent text-ink-2 hover:border-rule hover:text-ink"
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
