"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { capitalise } from "@/lib/format";

/** a/b: each member's share (0–100) of the shared divisions where they voted in line with the policy. */
export type CompareRow = { policy_id: number; name: string; topic: string | null; a: number; b: number; shared: number; aInLine: number; bInLine: number };

const SORTS = {
  gap: "Biggest difference first",
  closest: "Most similar first",
  a: "First member's score, high to low",
  b: "Second member's score, high to low",
  name: "Policy name, A–Z",
} as const;

/** Marker shapes: a filled circle for the first member, a hollow diamond for the second. */
export function MarkerA({ size = 12 }: { size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: "var(--marker-a)" }} aria-hidden />;
}
export function MarkerB({ size = 12 }: { size?: number }) {
  return (
    <span
      className="inline-block shrink-0 rotate-45"
      style={{ width: size * 0.8, height: size * 0.8, border: "2px solid var(--marker-b)", background: "var(--surface)" }}
      aria-hidden
    />
  );
}

export function CompareChart({ rows, aName, bName }: { rows: CompareRow[]; aName: string; bName: string }) {
  const [topic, setTopic] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("gap");
  const [limit, setLimit] = useState(15);

  const topics = useMemo(() => [...new Set(rows.map((r) => r.topic ?? "Uncategorised"))].sort(), [rows]);
  const shown = useMemo(() => {
    const by = {
      gap: (x: CompareRow, y: CompareRow) => Math.abs(y.a - y.b) - Math.abs(x.a - x.b),
      closest: (x: CompareRow, y: CompareRow) => Math.abs(x.a - x.b) - Math.abs(y.a - y.b),
      a: (x: CompareRow, y: CompareRow) => y.a - x.a,
      b: (x: CompareRow, y: CompareRow) => y.b - x.b,
      name: (x: CompareRow, y: CompareRow) => x.name.localeCompare(y.name),
    }[sort];
    return rows.filter((r) => !topic || (r.topic ?? "Uncategorised") === topic).sort((x, y) => by(x, y) || x.name.localeCompare(y.name));
  }, [rows, topic, sort]);

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Topic (draft grouping)</span>
          <select value={topic} onChange={(e) => (setTopic(e.target.value), setLimit(15))} className="min-h-10 rounded-md border border-line bg-page px-2">
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Sort by</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} className="min-h-10 rounded-md border border-line bg-page px-2">
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          <li className="inline-flex items-center gap-2"><MarkerA /> {aName}</li>
          <li className="inline-flex items-center gap-2"><MarkerB /> {bName}</li>
        </ul>
        <p className="text-ink-2" aria-live="polite">
          Showing {Math.min(limit, shown.length)} of {shown.length} shared policies
        </p>
      </div>

      <ul className="mt-3 divide-y divide-line border-y border-line">
        {shown.slice(0, limit).map((r) => (
          <li key={r.policy_id} className="grid gap-x-6 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(12rem,40%)]">
            <div>
              <Link href={`/policies/${r.policy_id}`} className="font-medium link">
                {capitalise(r.name)}
              </Link>
              <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-ink-2 tabular">
                <span className="inline-flex items-center gap-1.5">
                  <MarkerA size={10} /> {r.aInLine} of {r.shared} in line
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MarkerB size={10} /> {r.bInLine} of {r.shared} in line
                </span>
                {r.shared < 3 && <span className="font-semibold">limited evidence</span>}
              </p>
            </div>
            <div className="relative h-10" role="img" aria-label={`${aName} ${r.a.toFixed(0)}%, ${bName} ${r.b.toFixed(0)}%`}>
              <div className="absolute inset-x-0 top-1/2 h-px bg-axis" />
              <div className="absolute top-1 bottom-1 w-px bg-axis" style={{ left: "50%" }} />
              {/* A sits above the line and B below, so equal values never hide each other. */}
              <span className="absolute top-[calc(50%-14px)] -translate-x-1/2" style={{ left: `${r.a}%` }}>
                <MarkerA />
              </span>
              <span className="absolute top-[calc(50%+3px)] -translate-x-1/2" style={{ left: `${r.b}%` }}>
                <MarkerB />
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-1 hidden justify-end text-xs text-ink-2 md:flex" aria-hidden>
        <div className="flex w-[40%] min-w-48 justify-between">
          <span>0% in line</span>
          <span>50%</span>
          <span>100% in line</span>
        </div>
      </div>
      {shown.length > limit && (
        <button onClick={() => setLimit(limit + 30)} className="mt-4 min-h-11 rounded-md border border-line px-4 text-sm hover:border-ink-2">
          Show more ({shown.length - limit} remaining)
        </button>
      )}
    </div>
  );
}
