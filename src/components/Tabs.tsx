"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Page-level tabs; the active one is whichever href matches the current path. */
export function Tabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex gap-6 overflow-x-auto border-b border-line" aria-label="Sections">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-[3px] pb-3 whitespace-nowrap ${
              active ? "border-accent font-semibold text-ink" : "border-transparent text-ink-2 hover:text-ink"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
