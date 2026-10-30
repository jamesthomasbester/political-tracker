"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScrollRow } from "./ScrollRow";

const LINKS = [
  { href: "/", label: "Members", match: (p: string) => p === "/" || p.startsWith("/members") },
  { href: "/elections", label: "Elections", match: (p: string) => p.startsWith("/elections") || p.startsWith("/electorates") },
  { href: "/compare", label: "Compare", match: (p: string) => p.startsWith("/compare") },
  { href: "/policies", label: "Policies", match: (p: string) => p.startsWith("/policies") || p.startsWith("/parties") },
  { href: "/interests", label: "Interests", match: (p: string) => p.startsWith("/interests") },
  { href: "/donations", label: "Donations", match: (p: string) => p.startsWith("/donations") },
  { href: "/divisions", label: "Votes", match: (p: string) => p.startsWith("/divisions") },
  { href: "/statistics", label: "Statistics", match: (p: string) => p.startsWith("/statistics") },
  { href: "/about", label: "About", match: (p: string) => p.startsWith("/about") },
];

/** Global navigation. The current section has a green underline and aria-current. On a phone it is one row that scrolls sideways. */
export function SiteNav() {
  const pathname = usePathname();
  return (
    <ScrollRow active={pathname} className="-mx-4 gap-x-5 px-4 sm:mx-0 sm:flex-wrap sm:gap-x-7 sm:px-0">
      {LINKS.map((l) => {
        const active = l.match(pathname);
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center border-b-[3px] pt-1 text-[0.9375rem] whitespace-nowrap ${
                active ? "border-accent font-semibold text-ink" : "border-transparent text-ink-2 hover:border-rule hover:text-ink"
              }`}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ScrollRow>
  );
}
