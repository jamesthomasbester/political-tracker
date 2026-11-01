"use client";

import { usePathname } from "next/navigation";

/** The header search box. On a phone it's hidden on the home page, which opens with the same search. */
export function HeaderSearch() {
  const home = usePathname() === "/";
  // The "!" is needed because .field and .btn-primary in globals.css would otherwise win over these utilities.
  return (
    <form action="/" role="search" className={`order-first w-full min-w-0 sm:order-none sm:flex sm:w-auto ${home ? "hidden" : "flex"}`}>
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
