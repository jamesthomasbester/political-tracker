import type { KeyDate, StateCandidate, StateContest, StateResult } from "@/lib/state";
import { displayName, formatDate, party, partyAbbr } from "@/lib/format";
import { firstPreferenceSwing, twoCandidateSwing, type ResultsStatus } from "@/lib/vec-results";
import { districtUrl, type VotingInfo } from "@/lib/voting";
import type { CandidateCards, HtvCard } from "@/lib/htv-cards";
import { partyColor } from "./viz";
import { Chip, Initials, Kicker } from "./ui";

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
export function ResultTable({
  rows,
  showSwing = false,
  caption,
  swingNote = "Swing is the change in share, in percentage points, as published by the AEC.",
}: {
  rows: ResultTableRow[];
  showSwing?: boolean;
  caption?: string;
  swingNote?: string;
}) {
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
        {showSwing && ` ${swingNote}`}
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

/**
 * "How to vote in <district>": the two ballot papers, when and where to vote, how-to-vote cards
 * and how to fill in each paper. Instructions and links come from election.json (VotingInfo) and
 * are shown only once filled in; voting instructions are the VEC's own words, never ours.
 */
export function VotingHelp({
  district,
  region,
  keyDates,
  voting,
  htv,
}: {
  district: string;
  region: string | null;
  keyDates: KeyDate[];
  voting: VotingInfo;
  /** Registered cards matched to the candidates, in ballot order; omitted before any are fetched. */
  htv?: { byCandidate: CandidateCards<StateCandidate>[]; others: HtvCard[]; fetched_at: string | null };
}) {
  const early = keyDates.find((d) => /early voting/i.test(d.label));
  const day = keyDates.find((d) => /election day/i.test(d.label));
  const centres = districtUrl(voting.voting_centres_url, district);
  const cards = districtUrl(voting.how_to_vote_cards_url, district);
  const cardsLabel = voting.how_to_vote_cards_url?.includes("{slug}") ? `Registered how-to-vote cards for ${district} (VEC)` : "Every registered how-to-vote card (VEC)";
  const anyCards = !!htv && (htv.others.length > 0 || htv.byCandidate.some((b) => b.cards.length > 0));
  const instructions = [
    { house: "Lower house", text: voting.assembly_instructions },
    { house: "Upper house", text: voting.council_instructions },
  ].filter((i): i is { house: string; text: string } => !!i.text);
  const h3 = "font-semibold";
  return (
    <section aria-labelledby="how-to-vote" className="border-t border-ink/80 pt-5">
      <Kicker>Voting</Kicker>
      <h2 id="how-to-vote" className="serif mt-1 mb-5 text-2xl font-semibold sm:text-3xl">How to vote in {district}</h2>
      <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
        <div className="space-y-2">
          <h3 className={h3}>Two ballot papers</h3>
          <p className="text-ink-2">
            <span className="text-ink">Lower house (Legislative Assembly):</span> you choose the member for {district}, from the candidates
            above.
          </p>
          {region && (
            <p className="text-ink-2">
              <span className="text-ink">Upper house (Legislative Council):</span> you help elect the five members for the {region} Region.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <h3 className={h3}>When and where</h3>
          <ul className="space-y-1 text-ink-2">
            {early && (
              <li>
                <span className="text-ink">Early voting:</span> {early.detail}
              </li>
            )}
            {day && (
              <li>
                <span className="text-ink">Election day:</span> {day.detail}
              </li>
            )}
          </ul>
          <p className="flex flex-col gap-1 text-sm">
            {centres && (
              <a className="link" href={centres} data-track="outbound" data-track-label="vec-voting-centres">
                Voting centres for {district} (VEC)<span aria-hidden> ↗</span>
              </a>
            )}
            <a className="link" href={voting.voting_options_url} data-track="outbound" data-track-label="vec-voting-options">
              Early, postal and election-day voting (VEC)<span aria-hidden> ↗</span>
            </a>
          </p>
        </div>
        <div className="space-y-2">
          <h3 className={h3}>How-to-vote cards</h3>
          <p className="text-ink-2">
            Parties and candidates hand out cards showing the order they suggest. They&apos;re only suggestions: you can number the boxes in
            any order you choose.{!cards && !anyCards && " The VEC publishes every registered card on its website."}
            {anyCards && " The cards registered for this district are listed below."}
          </p>
          {cards && (
            <p className="text-sm">
              <a className="link" href={cards} data-track="outbound" data-track-label="vec-how-to-vote-cards">
                {cardsLabel}<span aria-hidden> ↗</span>
              </a>
            </p>
          )}
        </div>
        <div className="space-y-2">
          <h3 className={h3}>Filling in your ballot papers</h3>
          {instructions.map((i) => (
            <p key={i.house} className="text-ink-2">
              <span className="text-ink">{i.house}:</span> {i.text}
            </p>
          ))}
          {voting.notes.map((n) => (
            <p key={n.text} className="text-ink-2">
              {n.text}{" "}
              <span className="text-xs">
                (Source: <a className="link" href={n.source.url}>{n.source.label}</a>)
              </span>
            </p>
          ))}
          <p className="text-sm">
            <a className="link" href={voting.ballot_guide_url} data-track="outbound" data-track-label="vec-ballot-guide">
              The VEC&apos;s guide to filling in both ballot papers<span aria-hidden> ↗</span>
            </a>
          </p>
        </div>
      </div>
      {anyCards && htv && <HtvCardList district={district} htv={htv} />}
      <p className="mt-5 text-xs text-ink-2">
        {instructions.length > 0 ? "Instructions are quoted from the Victorian Electoral Commission" : "Links go to the Victorian Electoral Commission"}
        {voting.checked ? `, checked ${formatDate(voting.checked)}.` : "."}
      </p>
    </section>
  );
}

const CARD_TYPES: Record<HtvCard["type"], string> = { Single: "single", Combined: "combined", Multiple: "multiple" };

function CardLinks({ cards, by }: { cards: HtvCard[]; by: string }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {cards.map((card) => (
        <li key={card.number}>
          <a
            className="link"
            href={card.url}
            data-track="outbound"
            data-track-label="vec-htv-card"
            aria-label={`How-to-vote card ${card.number} from ${by}, ${CARD_TYPES[card.type]}, registered ${formatDate(card.registered)} (opens the VEC's copy)`}
          >
            Card {card.number}
            <span className="text-ink-2"> · {CARD_TYPES[card.type]}</span>
            <span aria-hidden> ↗</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * Every how-to-vote card registered for a district, by candidate in ballot order, then cards from
 * people and groups who aren't candidates. Links go to the VEC's copies; we don't keep the cards.
 */
function HtvCardList({ district, htv }: { district: string; htv: NonNullable<Parameters<typeof VotingHelp>[0]["htv"]> }) {
  const label = (c: StateCandidate) => (/^independent$/i.test(c.party) ? "Independent" : party(c.party).short);
  return (
    <div className="mt-6 border-t border-rule pt-4">
      <h3 id="htv-cards" className="font-semibold">Registered how-to-vote cards for {district}</h3>
      <p className="mt-1 max-w-3xl text-sm text-ink-2">
        Each card is registered with the VEC, which publishes them. Some candidates have several: a combined card also covers nearby districts or the
        upper house, and a multiple card covers every district a party contests.
      </p>
      <ul className="mt-3 divide-y divide-rule" aria-labelledby="htv-cards">
        {htv.byCandidate.map(({ candidate: c, cards }) => (
          <li key={c.name} className="grid gap-x-6 gap-y-1 py-2.5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <p>
              <span className="font-semibold">{c.name}</span> <span className="text-sm text-ink-2">{label(c)}</span>
            </p>
            {cards.length ? <CardLinks cards={cards} by={c.name} /> : <p className="text-sm text-ink-2">No card registered yet</p>}
          </li>
        ))}
        {htv.others.length > 0 && (
          <li className="grid gap-x-6 gap-y-1 py-2.5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <p>
              <span className="font-semibold">Not candidates</span>{" "}
              <span className="text-sm text-ink-2">Registered by unions, campaign groups and others</span>
            </p>
            <ul className="space-y-1 text-sm">
              {[...new Set(htv.others.map((o) => o.registered_by))].map((by) => (
                <li key={by}>
                  <span className="text-ink-2">{by}: </span>
                  <span className="inline-block">
                    <CardLinks cards={htv.others.filter((o) => o.registered_by === by)} by={by} />
                  </span>
                </li>
              ))}
            </ul>
          </li>
        )}
      </ul>
      {htv.fetched_at && <p className="mt-2 text-xs text-ink-2">List from the VEC, checked {fetchedAt(htv.fetched_at)}.</p>}
    </div>
  );
}

const fetchedAt = (iso: string) =>
  new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Melbourne", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * The 2026 count for one district: who is elected or ahead, the final two, first
 * preferences with the change since the previous contest, and how many votes are in.
 * "Ahead" only ever comes from a count after preferences, never from first preferences.
 */
export function DistrictResult({
  district,
  status,
  result,
  previous,
}: {
  district: string;
  status: ResultsStatus;
  result: StateResult | undefined;
  previous: StateContest | undefined;
}) {
  if (!result) {
    return (
      <section aria-labelledby="result" className="border-t border-ink/80 pt-5">
        <Kicker>Count in progress</Kicker>
        <h2 id="result" className="serif mt-1 text-2xl font-semibold sm:text-3xl">No figures for {district} yet</h2>
        <p className="mt-2 text-ink-2">The VEC hasn&apos;t published results for this district yet. This page updates as the count is loaded.</p>
      </section>
    );
  }
  const declared = status === "final" && result.elected;
  const lead = result.elected ?? result.leader;
  const fpSwing = previous ? firstPreferenceSwing(result.first_preferences, previous.first_preferences) : [];
  const tcpSwing = previous && result.final_two.length === 2 ? twoCandidateSwing(result.final_two, previous.two_candidate_preferred) : null;
  const since = previous ? (previous.contest === "2022 state election" ? "the 2022 election" : `the ${previous.contest}`) : null;
  const total = result.counted.total;
  return (
    <section aria-labelledby="result" className="space-y-5 border-t border-ink/80 pt-5">
      <div>
        <Kicker>{declared ? "Result" : "Count in progress"}</Kicker>
        <h2 id="result" className="serif mt-1 text-3xl font-semibold sm:text-4xl">
          {declared
            ? `${displayName(result.elected!.name)} elected`
            : lead
              ? `${displayName(lead.name)} ahead after preferences`
              : "First preferences so far"}
        </h2>
        {lead && (
          <p className="mt-1 flex items-center gap-2 text-ink-2">
            <span className="h-4 w-1 rounded-sm" style={{ background: partyColor(lead.party) }} aria-hidden />
            {lead.party}
          </p>
        )}
        {!declared && !lead && (
          <p className="mt-2 max-w-3xl text-ink-2">
            The VEC hasn&apos;t published a count after preferences yet. Under preferential voting the candidate leading on first preferences
            doesn&apos;t always win, so no one is shown as ahead.
          </p>
        )}
      </div>

      {result.final_two.length === 2 && (
        <div>
          <h3 className="mb-2 font-semibold">After preferences</h3>
          <TcpBar rows={result.final_two} />
          {since && (
            <p className="mt-2 text-sm text-ink-2">
              {tcpSwing === null
                ? `A different final two from ${since}, so there's no like-for-like swing.`
                : `A swing of ${Math.abs(tcpSwing).toFixed(1)} points ${tcpSwing >= 0 ? "to" : "against"} ${party(result.final_two[0].party).short} since ${since}.`}
              {!declared && " Figures from the VEC's indicative count, which changes as votes are added."}
            </p>
          )}
        </div>
      )}

      <div>
        <h3 className="mb-2 font-semibold">First preferences</h3>
        <ResultTable
          rows={result.first_preferences.map((r, i) => ({ ...r, swing: fpSwing[i] ?? null, elected: declared ? r.name === result.elected!.name : false }))}
          showSwing={!!previous}
          caption={`${district} 2026, first preferences`}
          swingNote={since ? `Swing is the change in share since ${since}, in percentage points: for a party, against its candidate then; for an independent, against their own result. A dash means they didn't run.` : ""}
        />
      </div>

      <p className="text-sm text-ink-2">
        {total !== null &&
          (declared
            ? `${total.toLocaleString()} votes, a turnout of ${result.counted.turnout_pct ?? "–"}% of enrolled voters. `
            : `${total.toLocaleString()} votes counted so far, ${result.counted.turnout_pct ?? "–"}% of enrolled voters. `)}
        Figures from the <a className="link" href={result.source_url}>Victorian Electoral Commission</a>, fetched {fetchedAt(result.fetched_at)}.
        {!declared && " They change as counting continues, until the VEC declares the result."}
      </p>
    </section>
  );
}
