"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FEATURED_ELECTION } from "@/lib/seo";

/** The header search box. The home page opens with the same search, so its header offers the current election guide instead (not on a phone, to keep the header short). */
export function HeaderSearch() {
  if (usePathname() === "/") {
    return (
      <Link href={FEATURED_ELECTION.href} className="btn-secondary hidden! min-h-10 items-center text-sm sm:inline-flex!">
        {FEATURED_ELECTION.headerLabel}
      </Link>
    );
  }
  // The "!" is needed because .field and .btn-primary in globals.css would otherwise win over these utilities.
  return (
    <form action="/" role="search" className="order-first flex w-full min-w-0 sm:order-none sm:flex sm:w-auto">
      <label htmlFor="site-search" className="sr-only">
        Search by suburb, postcode, member or electorate
      </label>
      <input
        id="site-search"
        name="q"
        placeholder="Suburb, postcode or member"
        className="field min-h-11 w-full min-w-0 rounded-r-none! sm:min-h-10 sm:w-72"
      />
      <button className="btn-primary min-h-11 rounded-l-none! px-3 text-sm sm:min-h-10">Search</button>
    </form>
  );
}
