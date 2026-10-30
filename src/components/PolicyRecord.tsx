"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { capitalise, divisionKind, formatDate, isNotEnough, positionLabel, splitDivisionName } from "@/lib/format";
import { PARLIAMENTS, inPeriod, type PeriodKey } from "@/lib/parliaments";

export type RecordVote = { division_id: number; date: string; name: string; policy_vote: string; vote: string | null };

export type RecordItem = {
  policy_id: number;
  name: string;
  /** They Vote For You agreement score, 0–100, across all years. Weighted; not a vote count. */
  agreement: number;
  /** They Vote For You's category ("for3", "not_enough", ...); shown as sourced. */
  category?: string | null;
  topic?: string | null;
  /** Individual votes, when available. Party pages pass averages without votes. */
  votes?: RecordVote[];
  /** Overrides the right-hand footnote (e.g. "Average of 12 parliamentarians"). */
  note?: string;
};

const SORTS = {
  strength: "Strongest position (score)",
  for: "Most in line with policy (score)",
  against: "Most against policy (score)",
  votes: "Most votes counted",
  name: "Policy name, A–Z",
} as const;
type SortKey = keyof typeof SORTS;

const PAGE = 12;
const LIMITED = 3; // fewer counted votes than this is flagged as limited evidence
const UNCATEGORISED = "Uncategorised";

const inLine = (v: RecordVote) => v.vote !== null && v.policy_vote.startsWith(v.vote);

/** Reads and writes filter state in the URL, so links and the back button keep it. */
function useUrlParam(key: string, fallback: string) {
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get(key);
    if (v !== null) setValue(v);
  }, [key]);
  const update = (next: string) => {
    setValue(next);
    const url = new URL(window.location.href);
    if (next === fallback) url.searchParams.delete(key);
    else url.searchParams.set(key, next);
    window.history.replaceState(window.history.state, "", url);
  };
  return [value, update] as const;
}

/**
 * How someone's votes line up with each policy: vote counts (filterable by
 * period) kept separate from the weighted all-years agreement score, with the
 * underlying divisions one click away.
 */
export function PolicyRecord({ items, showFilters = true }: { items: RecordItem[]; showFilters?: boolean }) {
  const [q, setQ] = useUrlParam("q", "");
  const [topic, setTopic] = useUrlParam("topic", "");
  const [period, setPeriod] = useUrlParam("period", "all");
  const [sort, setSort] = useUrlParam("sort", "strength");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<number | null>(null);
  const hasVotes = items.some((i) => i.votes);

  const topics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i.topic ?? UNCATEGORISED, (counts.get(i.topic ?? UNCATEGORISED) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => (a[0] === UNCATEGORISED ? 1 : b[0] === UNCATEGORISED ? -1 : a[0].localeCompare(b[0])));
  }, [items]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const scoped = items
      .map((i) => ({ ...i, periodVotes: i.votes?.filter((v) => inPeriod(v.date, period as PeriodKey)) }))
      .filter((i) => !needle || i.name.toLowerCase().includes(needle))
      .filter((i) => !topic || (i.topic ?? UNCATEGORISED) === topic)
      // A period filter only makes sense where there are votes in that period.
      .filter((i) => period === "all" || !hasVotes || (i.periodVotes?.some((v) => v.vote !== null) ?? false));
    const cast = (i: (typeof scoped)[number]) => i.periodVotes?.filter((v) => v.vote !== null).length ?? 0;
    // Positions TVFY calls "not enough votes" go last in every position-based sort.
    const ne = (i: (typeof scoped)[number]) => (isNotEnough(i.category) ? 1 : 0);
    const by: Record<SortKey, (a: (typeof scoped)[number], b: (typeof scoped)[number]) => number> = {
      strength: (a, b) => ne(a) - ne(b) || Math.abs(b.agreement - 50) - Math.abs(a.agreement - 50) || cast(b) - cast(a),
      for: (a, b) => ne(a) - ne(b) || b.agreement - a.agreement || cast(b) - cast(a),
      against: (a, b) => ne(a) - ne(b) || a.agreement - b.agreement || cast(b) - cast(a),
      votes: (a, b) => cast(b) - cast(a) || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return scoped.sort(by[(sort in SORTS ? sort : "strength") as SortKey]);
  }, [items, q, topic, period, sort, hasVotes]);

  const reset = () => setLimit(PAGE);

  return (
    <div>
      {showFilters && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">Search policies</span>
            <input
              value={q}
              onChange={(e) => (setQ(e.target.value), reset())}
              placeholder="e.g. housing"
              className="min-h-10 rounded-md border border-line bg-page px-3"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">Topic (draft grouping)</span>
            <select
              value={topic}
              onChange={(e) => (setTopic(e.target.value), reset())}
              className="min-h-10 rounded-md border border-line bg-page px-2"
            >
              <option value="">All topics</option>
              {topics.map(([t, n]) => (
                <option key={t} value={t}>
                  {t} ({n})
                </option>
              ))}
            </select>
          </label>
          {hasVotes && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-2">Votes counted from</span>
              <select
                value={period}
                onChange={(e) => (setPeriod(e.target.value), reset())}
                className="min-h-10 rounded-md border border-line bg-page px-2"
              >
                <option value="all">All years available</option>
                {PARLIAMENTS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">Sort by</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="min-h-10 rounded-md border border-line bg-page px-2">
              {Object.entries(SORTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p aria-live="polite">
          Showing <strong className="tabular">{Math.min(limit, rows.length)}</strong> of <strong className="tabular">{rows.length}</strong>{" "}
          {rows.length === 1 ? "policy" : "policies"}
          {period !== "all" && " with votes in this period"}
        </p>
        {hasVotes && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-ink-2">
            <li className="inline-flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-sm" style={{ background: "var(--inline)" }} aria-hidden />
              Votes in line with policy
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-sm" style={{ background: "var(--offline)" }} aria-hidden />
              Votes against policy
            </li>
          </ul>
        )}
      </div>

      <ul className="mt-3 divide-y divide-line border-y border-line">
        {rows.slice(0, limit).map((item) => (
          <PolicyRow
            key={item.policy_id}
            item={item}
            votes={item.periodVotes}
            periodLabel={period === "all" ? null : (PARLIAMENTS.find((p) => p.key === period)?.label ?? null)}
            expanded={open === item.policy_id}
            onToggle={() => setOpen(open === item.policy_id ? null : item.policy_id)}
          />
        ))}
      </ul>

      {rows.length === 0 && <p className="mt-4 text-ink-2">No policies match these filters.</p>}
      {rows.length > limit && (
        <button
          onClick={() => setLimit(limit + 24)}
          className="mt-4 min-h-11 rounded-md border border-line px-4 text-sm hover:border-ink-2"
        >
          Show more ({rows.length - limit} remaining)
        </button>
      )}
    </div>
  );
}

function PolicyRow({
  item,
  votes,
  periodLabel,
  expanded,
  onToggle,
}: {
  item: RecordItem;
  votes: RecordVote[] | undefined;
  periodLabel: string | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const panelId = useId();
  const cast = votes?.filter((v) => v.vote !== null) ?? [];
  const withPolicy = cast.filter(inLine).length;
  const against = cast.length - withPolicy;
  const missed = (votes?.length ?? 0) - cast.length;
  const counted = cast.length > 0;
  const limited = counted && cast.length < LIMITED;
  const share = counted ? (withPolicy / cast.length) * 100 : null;

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        disabled={!votes}
        className="block w-full py-4 text-left enabled:hover:bg-accent-soft/50 disabled:cursor-default"
      >
        <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="font-semibold">{capitalise(item.name)}</span>
          <span className="tabular">
            {counted ? (
              <>
                <strong>{withPolicy}</strong> of {cast.length} in line
              </>
            ) : votes ? (
              <span className="text-ink-2">No votes counted</span>
            ) : (
              <strong>{item.agreement.toFixed(0)}%</strong>
            )}
            {votes && (
              // An SVG chevron rather than ▾/▴, which aren't in the web font and need a system fallback font.
              <svg
                aria-hidden
                viewBox="0 0 12 12"
                className={`ml-2 inline-block size-3 text-ink-2 transition-transform ${expanded ? "rotate-180" : ""}`}
              >
                <path
                  d="M2.5 4.5 6 8l3.5-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </span>
        </span>

        {(share !== null || !votes) && (
          <span className={`mt-2 flex h-1.5 gap-[2px] ${limited ? "opacity-60" : ""}`} aria-hidden>
            {(share ?? item.agreement) > 0 && (
              <span className="h-full rounded-l-sm" style={{ width: `${share ?? item.agreement}%`, background: "var(--inline)" }} />
            )}
            {(share ?? item.agreement) < 100 && <span className="h-full flex-1 rounded-r-sm" style={{ background: "var(--offline)" }} />}
          </span>
        )}

        <span className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-ink-2">
          <span>
            {isNotEnough(item.category) ? (
              <>They Vote For You: not enough votes to say</>
            ) : (
              <>
                {positionLabel(item.category, item.agreement)}
                <span className="tabular"> · score {item.agreement.toFixed(0)}%</span>
                {periodLabel && <span> (all years)</span>}
              </>
            )}
          </span>
          <span className="tabular">
            {item.note ??
              (votes
                ? [counted && `${against} against`, missed > 0 && `${missed} not recorded voting`, limited && "limited evidence"]
                    .filter(Boolean)
                    .join(" · ")
                : "")}
          </span>
        </span>
      </button>

      {expanded && votes && (
        <div id={panelId} className="mb-5 space-y-3">
          <p className="text-sm text-ink-2">
            {cast.length} {cast.length === 1 ? "vote" : "votes"} counted{periodLabel ? ` in the ${periodLabel}` : ""}: {withPolicy} in line
            with the policy, {against} against
            {missed
              ? `, and ${missed} divisions held during their terms where they aren't recorded voting (absent, paired or on leave; the record doesn't say which)`
              : ""}
            . The score ({item.agreement.toFixed(0)}%) is They Vote For You&apos;s weighted measure across all years, so it can differ from
            these counts.{" "}
            <Link href={`/policies/${item.policy_id}`} className="link">
              About this policy
            </Link>
          </p>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {votes.map((v) => {
              const { title, stage } = splitDivisionName(v.name);
              const kind = divisionKind(v.name);
              return (
                <li key={v.division_id} className="grid gap-x-4 gap-y-1 p-3 text-sm sm:grid-cols-[6.5rem_minmax(0,1fr)_auto]">
                  <span className="text-ink-2 tabular">{formatDate(v.date)}</span>
                  <span>
                    <Link href={`/divisions/${v.division_id}`} className="link">
                      {title}
                    </Link>
                    <span className="block text-xs text-ink-2">
                      {[
                        stage,
                        kind?.label,
                        `Policy position: ${v.policy_vote.startsWith("aye") ? "Aye" : "No"}${v.policy_vote.endsWith("3") ? " (strong)" : ""}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="whitespace-nowrap sm:text-right">
                    {v.vote === null ? (
                      <span className="text-ink-2">Not recorded voting</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-block size-2.5 rounded-sm"
                          style={{ background: inLine(v) ? "var(--inline)" : "var(--offline)" }}
                          aria-hidden
                        />
                        Voted {v.vote === "aye" ? "Aye" : "No"} · {inLine(v) ? "in line" : "against"}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </li>
  );
}
