import Link from "next/link";
import { agreementLabel, party, partyName } from "@/lib/format";

// ---------- Party ----------

export function partyColor(name: string) {
  return `var(--party-${party(name).color})`;
}

export function PartyBadge({ name, full = false }: { name: string; full?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-ink-2">
      <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: partyColor(name) }} aria-hidden />
      {full ? partyName(name) : party(name).short}
    </span>
  );
}

// ---------- Agreement scale ----------

/**
 * Seven ordered bands from "consistently against" to "consistently for".
 * Diverging: red arm, grey midpoint, blue arm.
 */
export const BANDS = [
  { key: "against3", label: "Consistently against", max: 5, color: "var(--band-0)" },
  { key: "against2", label: "Almost always against", max: 15, color: "var(--band-1)" },
  { key: "against1", label: "Generally against", max: 40, color: "var(--band-2)" },
  { key: "mixed", label: "Mixture", max: 60, color: "var(--band-3)" },
  { key: "for1", label: "Generally for", max: 85, color: "var(--band-4)" },
  { key: "for2", label: "Almost always for", max: 95, color: "var(--band-5)" },
  { key: "for3", label: "Consistently for", max: 100, color: "var(--band-6)" },
] as const;

export function bandIndex(agreement: number): number {
  // Boundaries mirror agreementLabel(): >=95, >=85, >=60, >40, >15, >5
  if (agreement >= 95) return 6;
  if (agreement >= 85) return 5;
  if (agreement >= 60) return 4;
  if (agreement > 40) return 3;
  if (agreement > 15) return 2;
  if (agreement > 5) return 1;
  return 0;
}

export function BandLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {BANDS.map((b) => (
        <li key={b.key} className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full" style={{ background: b.color }} aria-hidden />
          {b.label}
        </li>
      ))}
    </ul>
  );
}

/** Axis labels shown above a column of tracks. */
export function TrackAxis() {
  return (
    <div className="relative h-4 text-[11px] text-muted tabular" aria-hidden>
      <span className="absolute left-0">Against</span>
      <span className="absolute left-1/2 -translate-x-1/2">Mixed</span>
      <span className="absolute right-0">For</span>
    </div>
  );
}

/** A single 0–100 track with one or two dots on it. */
export function Track({
  dots,
}: {
  dots: { value: number; color: string; tip: string; label?: string }[];
}) {
  const [lo, hi] = dots.length === 2 ? [Math.min(dots[0].value, dots[1].value), Math.max(dots[0].value, dots[1].value)] : [0, 0];
  return (
    <div className="relative h-6" role="img" aria-label={dots.map((d) => d.tip).join("; ")}>
      <div className="absolute inset-x-0 top-1/2 h-px bg-grid" />
      <div className="absolute top-1/4 h-1/2 w-px bg-axis" style={{ left: "50%" }} />
      {dots.length === 2 && (
        <div
          className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded bg-axis"
          style={{ left: `${lo}%`, width: `${hi - lo}%` }}
        />
      )}
      {dots.map((d, i) => (
        <span
          key={i}
          tabIndex={0}
          data-tip={d.tip}
          className="absolute top-1/2 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
          style={{ left: `${d.value}%` }}
        >
          <span
            className="block size-3 rounded-full"
            style={{ background: d.color, boxShadow: "0 0 0 2px var(--surface)" }}
          />
        </span>
      ))}
    </div>
  );
}

export function agreementTip(agreement: number | null, voted: boolean, policy: string) {
  return `${agreementLabel(agreement, voted)} ${policy}\n${voted && agreement !== null ? `${agreement.toFixed(0)}% agreement` : ""}`.trim();
}

// ---------- Stacked composition bar ----------

export type Segment = { key: string; value: number; color: string; tip: string };

/** A horizontal 100% stacked bar with 2px surface gaps between segments. */
export function StackedBar({ segments, total, height = 20 }: { segments: Segment[]; total?: number; height?: number }) {
  const sum = total ?? segments.reduce((s, x) => s + x.value, 0);
  if (sum === 0) return <div className="rounded bg-grid" style={{ height }} />;
  const shown = segments.filter((s) => s.value > 0);
  return (
    <div className="flex w-full gap-[2px]" style={{ height }}>
      {shown.map((s, i) => (
        <div
          key={s.key}
          tabIndex={0}
          data-tip={s.tip}
          className="outline-none focus-visible:ring-2 focus-visible:ring-accent"
          style={{
            width: `${(s.value / sum) * 100}%`,
            background: s.color,
            borderRadius: `${i === 0 ? 4 : 0}px ${i === shown.length - 1 ? 4 : 0}px ${i === shown.length - 1 ? 4 : 0}px ${i === 0 ? 4 : 0}px`,
          }}
        />
      ))}
    </div>
  );
}

// ---------- Misc ----------

export function VotePill({ vote }: { vote: string }) {
  const aye = vote.startsWith("aye");
  return (
    <span className="inline-flex items-center gap-1 text-sm font-medium">
      <span aria-hidden>{aye ? "✓" : "✕"}</span>
      {aye ? "Aye" : "No"}
    </span>
  );
}

export function MemberLink({ id, first, last }: { id: number; first: string; last: string }) {
  return (
    <Link className="link" href={`/members/${id}`}>
      {first} {last}
    </Link>
  );
}

export function DataTable({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-ink-2 hover:text-ink">{summary}</summary>
      <div className="mt-2 overflow-x-auto">{children}</div>
    </details>
  );
}
