"use client";

import { useEffect, useRef, useState } from "react";

/**
 * One shared tooltip for every chart mark. Any element with a `data-tip`
 * attribute shows it on hover or keyboard focus.
 */
export function Tooltip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const find = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-tip]") : null);

    const onMove = (e: PointerEvent) => {
      const el = find(e.target);
      setTip(el ? { text: el.dataset.tip!, x: e.clientX, y: e.clientY } : null);
    };
    const onFocus = (e: FocusEvent) => {
      const el = find(e.target);
      if (!el) return setTip(null);
      const r = el.getBoundingClientRect();
      setTip({ text: el.dataset.tip!, x: r.left + r.width / 2, y: r.top });
    };
    const hide = () => setTip(null);

    document.addEventListener("pointermove", onMove);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("scroll", hide, true);
    };
  }, []);

  if (!tip) return null;
  // Keep the tooltip on screen: flip left near the right edge.
  const width = ref.current?.offsetWidth ?? 220;
  const left = tip.x + 14 + width > window.innerWidth ? tip.x - width - 14 : tip.x + 14;
  return (
    <div ref={ref} className="viz-tip" role="tooltip" style={{ left: Math.max(8, left), top: tip.y + 14 }}>
      {tip.text}
    </div>
  );
}
