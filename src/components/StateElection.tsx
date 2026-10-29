import type { KeyDate, ResultRow, StateCandidate } from "@/lib/state";
import { displayName, partyAbbr } from "@/lib/format";
import { partyColor } from "./viz";
import { Chip } from "./ui";

/** Every candidate's first-preference result: name (party), votes, bar on a 0–100% track, share. */
export function ResultTable({ rows }: { rows: ResultRow[] }) {
  return (
    <div role="table" aria-label="First preference votes">
      <div role="row" className="grid grid-cols-[minmax(0,1fr)_auto_3.5rem] gap-x-4 border-b-2 border-ink pb-2 text-xs font-semibold tracking-wider uppercase sm:grid-cols-[minmax(0,14rem)_5rem_minmax(0,1fr)_3.5rem]">
        <span role="columnheader">Candidate</span>
        <span role="columnheader" className="text-right">Votes</span>
        <span role="columnheader" className="hidden sm:block" aria-hidden />
        <span role="columnheader" className="text-right">%</span>
      </div>
      {rows.map((r) => (
        <div
          role="row"
          key={r.name}
          className="grid grid-cols-[minmax(0,1fr)_auto_3.5rem] items-center gap-x-4 gap-y-1.5 border-b border-line py-2.5 text-sm sm:grid-cols-[minmax(0,14rem)_5rem_minmax(0,1fr)_3.5rem]"
          tabIndex={0}
          data-tip={`${displayName(r.name)}, ${r.party}\n${r.votes.toLocaleString()} votes (${r.pct.toFixed(1)}%)`}
        >
          <span role="cell" className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: partyColor(r.party) }} aria-hidden />
            <span className="truncate">
              {displayName(r.name)} <span className="text-xs text-ink-2">({partyAbbr(r.party)})</span>
            </span>
          </span>
          <span role="cell" className="text-right tabular">{r.votes.toLocaleString()}</span>
          <span role="cell" className="text-right font-semibold tabular sm:col-start-4 sm:row-start-1">{r.pct.toFixed(1)}%</span>
          {/* Below the row on phones; between votes and % from sm up. */}
          <span className="col-span-3 h-2 rounded-full bg-grid sm:col-span-1 sm:col-start-3 sm:row-start-1" aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${r.pct}%`, background: partyColor(r.party) }} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Two-candidate-preferred bar with a marker at 50%. */
export function TcpBar({ rows }: { rows: ResultRow[] }) {
  const [a, b] = rows;
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm font-semibold tabular">
        <span>{a.pct.toFixed(1)}%</span>
        <span>{b.pct.toFixed(1)}%</span>
      </div>
      <div className="relative flex h-3 gap-[2px]" role="img" aria-label={`${displayName(a.name)} ${a.pct}%, ${displayName(b.name)} ${b.pct}%`}>
        <div className="h-full rounded-l-full" style={{ width: `${a.pct}%`, background: partyColor(a.party) }} />
        <div className="h-full flex-1 rounded-r-full" style={{ background: partyColor(b.party) }} />
        <div className="absolute -top-1 -bottom-1 w-0.5 bg-ink" style={{ left: "50%" }} title="50%" />
      </div>
      <div className="mt-1.5 flex justify-between gap-4 text-sm">
        <span>
          {displayName(a.name)} <span className="text-ink-2">({partyAbbr(a.party)})</span>
        </span>
        <span className="text-right">
          {displayName(b.name)} <span className="text-ink-2">({partyAbbr(b.party)})</span>
        </span>
      </div>
    </div>
  );
}

function initials(name: string) {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** One candidate: party-coloured edge, initials, party, flags, bio with its sources. */
export function CandidateCard({ c, sitting, ranBefore }: { c: StateCandidate; sitting: boolean; ranBefore: string | null }) {
  return (
    <article className="flex gap-4 border-b border-line py-5 pl-4" style={{ borderLeft: `4px solid ${partyColor(c.party)}` }}>
      <div className="hidden size-16 shrink-0 items-center justify-center rounded-lg bg-grid text-lg font-semibold text-ink-2 sm:flex" aria-hidden>
        {initials(c.name)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{c.name}</h3>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-xs font-medium">
              <span className="size-2 rounded-full" style={{ background: partyColor(c.party) }} aria-hidden />
              {c.party}
            </span>
            {sitting && <Chip tone="accent">Sitting member</Chip>}
            {ranBefore && <Chip>{ranBefore}</Chip>}
          </div>
          {c.website && (
            <a href={c.website} className="shrink-0 text-sm underline underline-offset-2 hover:text-accent" rel="nofollow noopener">
              Website →
            </a>
          )}
        </div>

        {c.bio ? (
          <>
            <p className="mt-2 text-sm leading-relaxed">{c.bio}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              {!c.reviewed && <Chip tone="warn">Draft profile · not yet reviewed</Chip>}
              {c.sources.length > 0 && <span>Sources:</span>}
              {c.sources.map((s, i) => (
                <a key={i} href={s.url} className="underline underline-offset-2 hover:text-ink" rel="nofollow noopener">
                  {s.label}
                </a>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">No profile yet.</p>
        )}
      </div>
    </article>
  );
}

const dayMs = 86_400_000;

/** Election timeline; the next upcoming step is highlighted. */
export function KeyDates({ dates, today }: { dates: KeyDate[]; today: string }) {
  const nextIndex = dates.findIndex((d) => (d.end ?? d.date) >= today);
  return (
    <ol className="grid gap-3 sm:grid-cols-5">
      {dates.map((d, i) => {
        const past = (d.end ?? d.date) < today;
        const next = i === nextIndex;
        const days = Math.round((Date.parse(d.date) - Date.parse(today)) / dayMs);
        return (
          <li
            key={d.label}
            className={`rounded-lg border p-3 ${next ? "border-accent bg-accent-soft" : "border-line"} ${past ? "opacity-60" : ""}`}
          >
            <div className="text-xs font-semibold tracking-wide text-ink-2 uppercase">
              {new Date(d.date + "T00:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}
              {d.end && `–${new Date(d.end + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}`}
            </div>
            <div className="mt-1 font-semibold">{past ? `✓ ${d.label}` : d.label}</div>
            <div className="mt-0.5 text-xs text-ink-2">{next && days > 0 ? `In ${days} ${days === 1 ? "day" : "days"} · ${d.detail}` : d.detail}</div>
          </li>
        );
      })}
    </ol>
  );
}
