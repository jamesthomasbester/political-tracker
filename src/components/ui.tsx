import Link from "next/link";

/** Small uppercase breadcrumb above a page title. */
export function Eyebrow({ parts }: { parts: { label: string; href?: string }[] }) {
  return (
    <p className="text-xs font-semibold tracking-[0.08em] text-ink-2 uppercase">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1.5 text-muted">/</span>}
          {p.href ? (
            <Link href={p.href} className="hover:text-ink">
              {p.label}
            </Link>
          ) : (
            p.label
          )}
        </span>
      ))}
    </p>
  );
}

/** Headline numbers in one joined strip, divided by hairlines. */
export function StatStrip({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <section className="card grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {items.map((s) => (
        <div key={s.label} className="p-5">
          <div className="text-sm text-ink-2">{s.label}</div>
          <div className="mt-2 text-3xl font-semibold">{s.value}</div>
          {s.note && <div className="mt-2 text-sm text-ink-2">{s.note}</div>}
        </div>
      ))}
    </section>
  );
}

export function Card({
  title,
  subtitle,
  children,
  className = "",
  id,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`card scroll-mt-4 p-6 ${className}`}>
      {title && <h2 className="text-xl font-semibold">{title}</h2>}
      {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      <div className={title || subtitle ? "mt-5" : ""}>{children}</div>
    </section>
  );
}

/** Main content with a narrower context panel beside it (stacked on small screens). */
export function WithAside({ main, aside }: { main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-6">{main}</div>
      <aside className="min-w-0 space-y-6">{aside}</aside>
    </div>
  );
}

export function Chip({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "accent" | "warn" }) {
  const styles = {
    neutral: "bg-grid text-ink",
    accent: "bg-accent-soft text-ink",
    warn: "bg-warn-soft text-ink",
  }[tone];
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${styles}`}>{children}</span>;
}

/** A tinted note that qualifies the data next to it. */
export function Callout({ children, tone = "accent" }: { children: React.ReactNode; tone?: "accent" | "warn" }) {
  return (
    <div role="note" className={`rounded-lg p-4 text-sm leading-relaxed ${tone === "warn" ? "bg-warn-soft" : "bg-accent-soft"}`}>
      {children}
    </div>
  );
}

/** A list of rows separated by hairlines, used in side panels. */
export function RowList({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-line">{children}</ul>;
}

export type BarItem = {
  key: string;
  label: React.ReactNode;
  href?: string;
  value: number;
  display: string;
  sub?: React.ReactNode;
  subRight?: React.ReactNode;
  color?: string;
  tip?: string;
};

/**
 * Ranked horizontal bars: label and value on one line, the bar underneath.
 * Bars are scaled to `max` (default: the largest value).
 */
export function BarList({ items, max }: { items: BarItem[]; max?: number }) {
  const top = max ?? Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={i.key} className="py-4 first:pt-0 last:pb-0">
          <div className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 font-medium">
              {i.href ? (
                <Link href={i.href} className="hover:underline">
                  {i.label}
                </Link>
              ) : (
                i.label
              )}
            </span>
            <span className="shrink-0 font-semibold tabular">{i.display}</span>
          </div>
          <div
            className="mt-2.5 h-2.5 outline-none focus-visible:ring-2 focus-visible:ring-accent"
            tabIndex={i.tip ? 0 : undefined}
            data-tip={i.tip}
          >
            <div
              className="h-full rounded-r"
              style={{ width: `${Math.max((i.value / top) * 100, 0.75)}%`, background: i.color ?? "var(--bar)" }}
            />
          </div>
          {(i.sub || i.subRight) && (
            <div className="mt-2 flex justify-between gap-4 text-sm text-ink-2">
              <span>{i.sub}</span>
              <span className="shrink-0 text-right whitespace-nowrap">{i.subRight}</span>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Link-based segmented control; state lives in the URL so it works without JavaScript. */
export function SegmentedLinks({ options, active }: { options: { key: string; label: string; href: string }[]; active: string }) {
  return (
    <div className="inline-flex flex-wrap gap-2" role="tablist">
      {options.map((o) => (
        <Link
          key={o.key}
          href={o.href}
          scroll={false}
          role="tab"
          aria-selected={o.key === active}
          className={`rounded-md border px-3 py-1.5 text-sm ${
            o.key === active ? "border-accent bg-accent-soft font-medium" : "border-line hover:border-ink-2"
          }`}
        >
          {o.label}
        </Link>
      ))}
    </div>
  );
}
