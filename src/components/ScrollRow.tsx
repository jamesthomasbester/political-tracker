"use client";

import { useEffect, useRef } from "react";

/**
 * A list that stays on one line and scrolls sideways when it doesn't fit, as on a phone. The current
 * item ([aria-current]) is scrolled into view, and data-more tells the CSS which edges to fade.
 */
export function ScrollRow({ children, className = "", active }: { children: React.ReactNode; className?: string; active?: string }) {
  const ref = useRef<HTMLUListElement>(null);

  // Bring the current item into view when it changes. Only this row scrolls; scrollIntoView would also move the page.
  useEffect(() => {
    const row = ref.current;
    const current = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && current && current.offsetLeft + current.offsetWidth > row.scrollLeft + row.clientWidth)
      row.scrollLeft = current.offsetLeft - 16;
  }, [active]);

  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const mark = () => {
      const start = row.scrollLeft > 1;
      const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
      if (start && end) row.dataset.more = "both";
      else if (start) row.dataset.more = "start";
      else if (end) row.dataset.more = "end";
      else delete row.dataset.more;
    };
    mark();
    row.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    return () => {
      row.removeEventListener("scroll", mark);
      window.removeEventListener("resize", mark);
    };
  }, []);

  return (
    <ul ref={ref} className={`scroll-row flex flex-nowrap overflow-x-auto ${className}`}>
      {children}
    </ul>
  );
}
