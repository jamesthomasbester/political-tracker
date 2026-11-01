import { correctionHref } from "@/lib/seo";
import Link from "next/link";

/** Breadcrumb trail: plain links separated by chevrons; the last item is the current page. */
export function Eyebrow({ parts }: { parts: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-y-1 text-sm text-ink-2">
        {parts.map((p, i) => (
          <li key={i} className="flex items-center">
            {i > 0 && (
              <span className="mx-2 text-axis" aria-hidden>
                ›
              </span>
            )}
            {p.href ? (
              <Link href={p.href} className="underline-offset-2 hover:text-ink hover:underline">
                {p.label}
              </Link>
            ) : (
              <span aria-current={i === parts.length - 1 ? "page" : undefined}>{p.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Small uppercase label above a title or section (election context, section introductions). */
export function Kicker({ children, as: Tag = "p" }: { children: React.ReactNode; as?: "p" | "span" }) {
  return <Tag className="kicker">{children}</Tag>;
}

/**
 * Page identity: breadcrumbs, optional kicker, serif title, lede and metadata.
 * "display" is for landing and electorate pages; "page" keeps analytical pages compact.
 */
export function PageHeader({
  crumbs,
  kicker,
  title,
  lede,
  meta,
  aside,
  size = "page",
}: {
  crumbs?: { label: string; href?: string }[];
  kicker?: React.ReactNode;
  title: React.ReactNode;
  lede?: React.ReactNode;
  meta?: React.ReactNode;
  aside?: React.ReactNode;
  size?: "display" | "page";
}) {
  return (
    <header className="space-y-4">
      {crumbs && <Eyebrow parts={crumbs} />}
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="max-w-4xl min-w-0 space-y-3">
          {kicker && <Kicker>{kicker}</Kicker>}
          <h1
            className={`serif font-semibold ${
              size === "display" ? "text-[2.5rem] leading-[1.05] sm:text-6xl lg:text-7xl" : "text-[2rem] leading-tight sm:text-5xl"
            }`}
          >
            {title}
          </h1>
          {lede && <div className="max-w-3xl text-lg text-ink-2 sm:text-xl">{lede}</div>}
          {meta && <div className="text-ink-2">{meta}</div>}
        </div>
        {aside}
      </div>
    </header>
  );
}

/** Headline numbers in one filled strip, divided by hairlines. */
export function StatStrip({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <section className="grid divide-y divide-rule rounded-md bg-surface-2 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {items.map((s) => (
        <div key={s.label} className="p-5">
          <div className="text-sm text-ink-2">{s.label}</div>
          <div className="serif mt-1 text-4xl font-semibold tabular">{s.value}</div>
          {s.note && <div className="mt-1.5 text-sm text-ink-2">{s.note}</div>}
        </div>
      ))}
    </section>
  );
}

/**
 * A page section. By default it's separated by a rule with a serif heading, not
 * boxed; pass `boxed` for genuinely distinct content such as controls or notes.
 */
export function Card({
  title,
  subtitle,
  kicker,
  children,
  className = "",
  id,
  boxed = false,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  kicker?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
  boxed?: boolean;
}) {
  const hasHead = title || subtitle || kicker;
  return (
    <section id={id} className={`scroll-mt-4 ${boxed ? "card p-5 sm:p-6" : "border-t border-ink/80 pt-5"} ${className}`}>
      {kicker && <Kicker>{kicker}</Kicker>}
      {title && <h2 className={`serif text-2xl font-semibold sm:text-[1.75rem] ${kicker ? "mt-1" : ""}`}>{title}</h2>}
      {subtitle && <div className="mt-1.5 max-w-3xl text-ink-2">{subtitle}</div>}
      <div className={hasHead ? "mt-5" : ""}>{children}</div>
    </section>
  );
}

/** Main content with a narrower context column, separated by a rule (stacked below on small screens). */
export function WithAside({ main, aside }: { main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-0">
      <div className="min-w-0 space-y-10 lg:pr-10">{main}</div>
      <aside className="min-w-0 space-y-8 lg:border-l lg:border-rule lg:pl-10">{aside}</aside>
    </div>
  );
}

/** Neutral status label. Tones never imply endorsement. */
export function Chip({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "accent" | "warn" }) {
  const styles = {
    neutral: "bg-surface-2 text-ink",
    accent: "bg-accent-soft text-ink",
    warn: "bg-warn-soft text-ink",
  }[tone];
  return <span className={`inline-block rounded-sm px-2 py-0.5 text-xs font-semibold ${styles}`}>{children}</span>;
}

/** A filled note that qualifies the data next to it. */
export function Callout({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "accent" | "warn" }) {
  return (
    <div
      role="note"
      className={`rounded-md p-4 text-sm leading-relaxed ${tone === "warn" ? "bg-warn-soft" : tone === "accent" ? "bg-accent-soft" : "bg-surface-2"}`}
    >
      {children}
    </div>
  );
}

/** A list of rows separated by hairlines. */
export function RowList({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-rule">{children}</ul>;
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
 * Ranked horizontal bars on a quiet track: label and value on one line, the bar
 * underneath. All rows share one scale (`max`, default the largest value).
 */
export function BarList({ items, max }: { items: BarItem[]; max?: number }) {
  const top = max ?? Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="divide-y divide-rule">
      {items.map((i) => (
        <li key={i.key} className="py-3.5 first:pt-0 last:pb-0">
          <div className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 font-medium">
              {i.href ? (
                <Link href={i.href} className="link">
                  {i.label}
                </Link>
              ) : (
                i.label
              )}
            </span>
            <span className="shrink-0 font-semibold tabular">{i.display}</span>
          </div>
          <div
            className="mt-2 h-2.5 rounded-sm bg-grid outline-none focus-visible:ring-2 focus-visible:ring-accent"
            tabIndex={i.tip ? 0 : undefined}
            data-tip={i.tip}
          >
            <div
              className="h-full rounded-sm"
              style={{ width: `${Math.max((i.value / top) * 100, 0.75)}%`, background: i.color ?? "var(--bar)" }}
            />
          </div>
          {(i.sub || i.subRight) && (
            <div className="mt-1.5 flex justify-between gap-4 text-sm text-ink-2">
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
    <div className="inline-flex flex-wrap gap-2">
      {options.map((o) => (
        <Link
          key={o.key}
          href={o.href}
          scroll={false}
          aria-current={o.key === active ? "true" : undefined}
          className={`inline-flex min-h-10 items-center rounded-md border px-3.5 text-sm ${
            o.key === active ? "border-accent bg-accent text-accent-ink font-semibold" : "border-axis hover:border-accent hover:text-accent"
          }`}
        >
          {o.label}
        </Link>
      ))}
    </div>
  );
}

/**
 * Initials in a fixed-size square: the fallback wherever no licensed portrait
 * exists, so every person gets the same visual weight. An optional party
 * colour appears only as a thin edge, never as the fill.
 */
/** A person's photo where an openly licensed one exists, otherwise their initials. Decorative: the name is always shown beside it. */
export function Avatar({ name, photo, size = 64, edge }: { name: string; photo?: { file: string } | null; size?: number; edge?: string }) {
  if (!photo) return <Initials name={name} size={size} edge={edge} />;
  return (
    <span aria-hidden className="relative inline-block shrink-0 overflow-hidden rounded-md bg-surface-2" style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small local thumbnails */}
      <img src={photo.file} alt="" width={size} height={size} loading="lazy" className="size-full object-cover object-top" />
      {edge && <span className="absolute inset-x-0 bottom-0 h-1" style={{ background: edge }} />}
    </span>
  );
}

export function Initials({ name, size = 64, edge }: { name: string; size?: number; edge?: string }) {
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return (
    <span
      aria-hidden
      className="serif inline-flex shrink-0 items-center justify-center rounded-md bg-surface-2 font-semibold text-ink-2"
      style={{ width: size, height: size, fontSize: size * 0.36, boxShadow: edge ? `inset 0 -4px 0 ${edge}` : undefined }}
    >
      {letters}
    </span>
  );
}

/** A prefilled email for reporting a mistake in this record. */
export function ReportCorrection({ record, path }: { record: string; path: string }) {
  return (
    <p className="text-sm text-ink-2">
      Spotted a mistake? <a className="link" href={correctionHref(record, path)}>Report a correction</a>.
    </p>
  );
}
