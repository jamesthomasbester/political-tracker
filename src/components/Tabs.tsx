"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScrollRow } from "./ScrollRow";

/**
 * Page-level tabs; the active one is whichever href matches the current path.
 * On narrow screens they stay on one line and scroll sideways (with a fade at
 * the edge), and the selected underline sits inside each tab's own box.
 */
export function Tabs({ tabs, label = "Sections" }: { tabs: { href: string; label: string }[]; label?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="border-b border-rule">
      <ScrollRow active={pathname} className="gap-x-6">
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
      </ScrollRow>
    </nav>
  );
}
