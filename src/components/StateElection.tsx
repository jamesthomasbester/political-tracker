import type { KeyDate, StateCandidate } from "@/lib/state";
import { displayName, partyAbbr } from "@/lib/format";
import { partyColor } from "./viz";
import { Chip, Initials } from "./ui";

export type ResultTableRow = {
  name: string;
  party: string;
  votes: number;
  pct: number;
  /** Change in first-preference share; only pass where the source publishes a valid comparison. */
  swing?: number | null;
  elected?: boolean;
  href?: string;
};

/**
 * First-preference results: candidate (party code), votes, share, optional swing,
 * and a bar on a fixed 0–100% track. Lays out by its container's width, so the
 * same table works in a side column and full width. Shared by federal and state pages.
 */
export function ResultTable({ rows, showSwing = false, caption }: { rows: ResultTableRow[]; showSwing?: boolean; caption?: string }) {
  const cols = showSwing
    ? "grid-cols-[minmax(0,1fr)_auto_3.75rem] @xl:grid-cols-[minmax(0,15rem)_5rem_minmax(0,1fr)_3.75rem_3.75rem]"
    : "grid-cols-[minmax(0,1fr)_auto_3.75rem] @xl:grid-cols-[minmax(0,15rem)_5rem_minmax(0,1fr)_3.75rem]";
  return (
    <div className="@container">
      {caption && <h3 className="sr-only">{caption}</h3>}
      <div>
        <div aria-hidden className={`grid ${cols} gap-x-4 border-b border-ink/70 pb-2 text-xs font-semibold tracking-wider text-ink-2 uppercase`}>
          <span>Candidate</span>
          <span className="text-right">Votes</span>
          <span className="hidden @xl:block" />
          <span className="text-right">Share</span>
          {showSwing && <span className="hidden text-right @xl:block">Swing</span>}
        </div>
        {rows.map((r) => (
          <div key={r.name} className={`grid ${cols} items-center gap-x-4 gap-y-1.5 border-b border-rule py-2.5 text-[0.9375rem]`}>
            <span className="flex min-w-0 items-start gap-2">
              <span className="mt-1.5 h-3 w-1 shrink-0 rounded-sm" style={{ background: partyColor(r.party) }} />
              <span>
                {r.href ? (
                  <a href={r.href} className="link">
                    {displayName(r.name)}
                  </a>
                ) : (
                  displayName(r.name)
                )}{" "}
                <span className="text-xs text-ink-2">({partyAbbr(r.party)})</span>
                {r.elected && <span className="ml-1.5 text-xs font-semibold text-ink-2">Elected</span>}
              </span>
            </span>
            <span className="text-right tabular">
              {r.votes.toLocaleString()}
              <span className="sr-only"> votes,</span>
            </span>
            <span className="text-right font-semibold tabular @xl:col-start-4 @xl:row-start-1">{r.pct.toFixed(1)}%</span>
            {showSwing && (
              <span className="hidden text-right text-ink-2 tabular @xl:col-start-5 @xl:row-start-1 @xl:block">
                <span className="sr-only">swing </span>
                {r.swing == null ? "—" : `${r.swing > 0 ? "+" : r.swing < 0 ? "−" : "±"}${Math.abs(r.swing).toFixed(1)}`}
              </span>
            )}
            <span aria-hidden className="col-span-3 h-2 rounded-sm bg-grid @xl:col-span-1 @xl:col-start-3 @xl:row-start-1">
              <span className="block h-full rounded-sm" style={{ width: `${r.pct}%`, background: partyColor(r.party) }} />
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-2">
        Bars show each candidate&apos;s share of formal first-preference votes on a 0–100% scale.
        {showSwing && " Swing is the change in share, in percentage points, as published by the AEC."}
      </p>
    </div>
  );
}

/** Two-candidate-preferred bar with a marker at 50%. Values are always printed, not just drawn. */
export function TcpBar({ rows }: { rows: { name: string; party: string; pct: number }[] }) {
  const [a, b] = rows;
  return (
    <figure>
      <div className="mb-1.5 flex justify-between text-sm font-semibold tabular">
        <span>{a.pct.toFixed(1)}%</span>
        <span>{b.pct.toFixed(1)}%</span>
      </div>
      <div
        className="relative flex h-3 gap-[2px]"
        role="img"
        aria-label={`${displayName(a.name)} ${a.pct.toFixed(1)}%, ${displayName(b.name)} ${b.pct.toFixed(1)}% after preferences`}
      >
        <div className="h-full rounded-l-sm" style={{ width: `${a.pct}%`, background: partyColor(a.party) }} />
        <div className="h-full flex-1 rounded-r-sm" style={{ background: partyColor(b.party) }} />
        <div className="absolute -top-1 -bottom-1 w-0.5 bg-ink" style={{ left: "50%" }} />
      </div>
      <figcaption className="mt-1.5 flex justify-between gap-4 text-sm">
        <span>
          {displayName(a.name)} <span className="text-ink-2">({partyAbbr(a.party)})</span>
        </span>
        <span className="text-right">
          {displayName(b.name)} <span className="text-ink-2">({partyAbbr(b.party)})</span>
        </span>
      </figcaption>
      <p className="mt-1 text-xs text-ink-2">The vertical line marks 50%.</p>
    </figure>
  );
}

/**
 * One candidate row: initials (no unlicensed photos), name, party, candidacy
 * status, biography, links. Candidacy status and profile review status are
 * shown separately; neither implies endorsement or official nomination.
 */
export function CandidateCard({ c, sitting, ranBefore }: { c: StateCandidate; sitting: boolean; ranBefore: string | null }) {
  return (
    <article className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 py-5 sm:gap-x-5">
      <Initials name={c.name} size={64} edge={partyColor(c.party)} />
      <div className="min-w-0 space-y-1.5">
        {/* Written out, never a numbered box: a number in a box reads like a how-to-vote preference. */}
        {c.ballot_position != null && (
          <p className="text-xs font-semibold tracking-wider text-ink-2 uppercase tabular">Ballot position {c.ballot_position}</p>
        )}
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="serif text-xl font-semibold sm:text-2xl">{c.name}</h3>
          {c.website && (
            <a href={c.website} className="link shrink-0 text-sm" rel="nofollow noopener" data-track="campaign-website" data-track-label={c.name}>
              Campaign website<span aria-hidden> ↗</span>
            </a>
          )}
        </div>
        <p className="flex items-center gap-2 text-[0.9375rem]">
          <span className="h-4 w-1 rounded-sm" style={{ background: partyColor(c.party) }} aria-hidden />
          {c.party}
        </p>
        <div className="flex flex-wrap gap-2">
          <Chip>{c.status === "nominated" ? "Nominated (VEC list)" : "Announced, not yet nominated"}</Chip>
          {sitting && <Chip>Sitting member</Chip>}
          {ranBefore && <Chip>{ranBefore}</Chip>}
        </div>
      </div>
      <div className="col-span-2 space-y-2 sm:col-span-1 sm:col-start-2">
        {c.bio ? (
          <>
            <p className="max-w-[65ch]">{c.bio}</p>
            <details className="text-xs text-ink-2">
              <summary className="cursor-pointer">
                {c.reviewed ? "Profile sources" : "Draft profile, not yet reviewed · sources"} ({c.sources.length})
              </summary>
              <ul className="mt-1.5 space-y-1 pl-4">
                {c.sources.map((s, i) => (
                  <li key={i} className="list-disc">
                    <a href={s.url} className="link" rel="nofollow noopener">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : null}
      </div>
    </article>
  );
}

/** Compact election timeline; the next upcoming step is marked. */
export function KeyDates({ dates, today }: { dates: KeyDate[]; today: string }) {
  const nextIndex = dates.findIndex((d) => (d.end ?? d.date) >= today);
  const fmt = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  return (
    <ol className="grid gap-x-6 gap-y-3 border-y border-rule py-4 sm:grid-cols-3 lg:grid-cols-5">
      {dates.map((d, i) => {
        const past = (d.end ?? d.date) < today;
        const next = i === nextIndex;
        return (
          <li key={d.label} className={`border-l-[3px] pl-3 ${next ? "border-accent" : "border-rule"} ${past ? "text-ink-2" : ""}`}>
            <div className="text-xs font-semibold tracking-wider text-ink-2 uppercase tabular">
              {fmt(d.date)}
              {d.end && `–${fmt(d.end)}`}
              {next && <span className="ml-1.5 text-ochre">· Next</span>}
            </div>
            <div className={`text-[0.9375rem] ${next ? "font-semibold" : ""}`}>
              {past && <span className="sr-only">Completed: </span>}
              {d.label}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
