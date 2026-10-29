"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { agreementLabel, capitalise, formatDate } from "@/lib/format";

export type RecordVote = { division_id: number; date: string; name: string; policy_vote: string; vote: string | null };

export type RecordItem = {
  policy_id: number;
  name: string;
  /** They Vote For You agreement score, 0-100. */
  agreement: number;
  /** Individual votes, when available. Without them the bar shows the agreement score. */
  votes?: RecordVote[];
  /** Overrides the right-hand footnote (e.g. "Average of 12 MPs"). */
  note?: string;
};

const SORTS = {
  strength: "Clearest positions",
  for: "Most in favour",
  against: "Most against",
  votes: "Most votes",
  name: "A–Z",
} as const;

const inLine = (v: RecordVote) => v.vote !== null && v.policy_vote.startsWith(v.vote);

/** How someone voted on each policy: summary bar first, the underlying votes on demand. */
export function PolicyRecord({ items, pageSize = 12 }: { items: RecordItem[]; pageSize?: number }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("strength");
  const [limit, setLimit] = useState(pageSize);
  const [open, setOpen] = useState<number | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const voteCount = (i: RecordItem) => i.votes?.filter((v) => v.vote !== null).length ?? 0;
    const by = {
      strength: (a: RecordItem, b: RecordItem) =>
        Math.abs(b.agreement - 50) - Math.abs(a.agreement - 50) || voteCount(b) - voteCount(a),
      for: (a: RecordItem, b: RecordItem) => b.agreement - a.agreement || voteCount(b) - voteCount(a),
      against: (a: RecordItem, b: RecordItem) => a.agreement - b.agreement || voteCount(b) - voteCount(a),
      votes: (a: RecordItem, b: RecordItem) => voteCount(b) - voteCount(a),
      name: (a: RecordItem, b: RecordItem) => a.name.localeCompare(b.name),
    }[sort];
    return items.filter((i) => !needle || i.name.toLowerCase().includes(needle)).sort(by);
  }, [items, q, sort]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex gap-4 text-sm text-ink-2">
          <li className="inline-flex items-center gap-1.5">
            <span className="inline-block size-3 rounded-sm" style={{ background: "var(--inline)" }} aria-hidden />
            In line with policy
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="inline-block size-3 rounded-sm" style={{ background: "var(--offline)" }} aria-hidden />
            Against policy
          </li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter policies…"
            aria-label="Filter policies"
            className="w-40 rounded-md border border-line bg-page px-3 py-1.5 text-sm"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}
            aria-label="Sort policies"
            className="rounded-md border border-line bg-page px-2 py-1.5 text-sm"
          >
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      <ul className="mt-5 divide-y divide-line">
        {rows.slice(0, limit).map((item) => (
          <PolicyRow
            key={item.policy_id}
            item={item}
            expanded={open === item.policy_id}
            onToggle={() => setOpen(open === item.policy_id ? null : item.policy_id)}
          />
        ))}
      </ul>

      {rows.length === 0 && <p className="mt-4 text-sm text-ink-2">No policies match.</p>}
      {rows.length > limit && (
        <button onClick={() => setLimit(limit + 24)} className="mt-4 text-sm text-accent hover:underline">
          Show more ({rows.length - limit} more policies)
        </button>
      )}
    </div>
  );
}

function PolicyRow({ item, expanded, onToggle }: { item: RecordItem; expanded: boolean; onToggle: () => void }) {
  const cast = item.votes?.filter((v) => v.vote !== null) ?? [];
  const withPolicy = cast.filter(inLine).length;
  const missed = (item.votes?.length ?? 0) - cast.length;
  const hasVotes = cast.length > 0;
  const share = hasVotes ? (withPolicy / cast.length) * 100 : item.agreement;

  const footnote =
    item.note ??
    (!hasVotes
      ? "Individual votes not loaded"
      : missed > 0
        ? `${missed} other ${missed === 1 ? "division" : "divisions"} not voted`
        : cast.length <= 2
          ? `Limited record · ${cast.length} ${cast.length === 1 ? "vote" : "votes"}`
          : `All ${cast.length} divisions voted`);

  return (
    <li className="py-5 first:pt-0">
      <div className="flex items-baseline justify-between gap-4">
        <Link href={`/policies/${item.policy_id}`} className="min-w-0 font-semibold hover:underline">
          {capitalise(item.name)}
        </Link>
        {hasVotes ? (
          <button
            onClick={onToggle}
            aria-expanded={expanded}
            className="shrink-0 rounded px-1 text-right tabular hover:bg-grid"
            title="Show the votes"
          >
            {withPolicy} of {cast.length} <span aria-hidden>{expanded ? "▴" : "▾"}</span>
          </button>
        ) : (
          <span className="shrink-0 font-semibold tabular">{item.agreement.toFixed(0)}%</span>
        )}
      </div>

      <div
        className="mt-2.5 flex h-2.5 gap-[2px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
        tabIndex={0}
        data-tip={
          hasVotes
            ? `${capitalise(item.name)}\nIn line with policy: ${withPolicy}\nAgainst policy: ${cast.length - withPolicy}${missed ? `\nDidn't vote: ${missed}` : ""}\nAgreement score: ${item.agreement.toFixed(0)}%`
            : `${capitalise(item.name)}\nAgreement: ${item.agreement.toFixed(0)}%`
        }
      >
        {share > 0 && <div className="h-full rounded-l" style={{ width: `${share}%`, background: "var(--inline)", borderRadius: share >= 100 ? 4 : undefined }} />}
        {share < 100 && <div className="h-full flex-1 rounded-r" style={{ background: "var(--offline)", borderRadius: share <= 0 ? 4 : undefined }} />}
      </div>

      <div className="mt-2 flex justify-between gap-4 text-sm text-ink-2">
        <span>{agreementLabel(item.agreement, true)}</span>
        <span className="text-right">{footnote}</span>
      </div>

      {expanded && item.votes && (
        <div className="mt-4 overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-3 py-2 font-normal">Date</th>
                <th className="px-3 py-2 font-normal">Division</th>
                <th className="px-3 py-2 font-normal">Policy</th>
                <th className="px-3 py-2 font-normal">Voted</th>
              </tr>
            </thead>
            <tbody>
              {item.votes.map((v) => (
                <tr key={v.division_id} className="border-b border-line align-top last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap text-ink-2 tabular">{formatDate(v.date)}</td>
                  <td className="px-3 py-2">
                    <Link href={`/divisions/${v.division_id}`} className="hover:underline">
                      {v.name}
                    </Link>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-ink-2">
                    {v.policy_vote.startsWith("aye") ? "Aye" : "No"}
                    {v.policy_vote.endsWith("3") && " (strong)"}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {v.vote === null ? (
                      <span className="text-muted">Didn&apos;t vote</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-block size-2.5 rounded-sm"
                          style={{ background: inLine(v) ? "var(--inline)" : "var(--offline)" }}
                          aria-hidden
                        />
                        {v.vote === "aye" ? "Aye" : "No"}
                        <span className="text-muted">· {inLine(v) ? "in line" : "against"}</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </li>
  );
}
