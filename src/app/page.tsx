import { TrackSearch } from "@/components/Telemetry";
import Link from "next/link";
import { findSuburbs, listMembers, listParties, type Person, type Suburb } from "@/lib/queries";
import { PostcodeResult, SuburbResult } from "@/components/PostcodeResult";
import {
  PARTICIPATION_DEFINITION,
  PARTICIPATION_LABEL,
  localityRegion,
  parseSuburbQuery,
  partyName,
  participation,
} from "@/lib/format";
import { PartyBadge, StackedBar, partyColor } from "@/components/viz";
import { SegmentedLinks } from "@/components/ui";
import { FEATURED_ELECTION, isOpenEndedSearch, pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Search = { q?: string; house?: string; party?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }) {
  const { q } = await searchParams;
  return pageMeta({
    title: "Find your Australian MP and see how they vote",
    description: "Enter your suburb or postcode to find your federal MP and senators, then see how they vote, what they've declared and who has donated to them.",
    path: "/",
    noindex: isOpenEndedSearch(q),
  });
}

export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  // 3-digit NT postcodes are often typed without the leading zero.
  const postcode = /^\d{3,4}$/.test(q) ? q.padStart(4, "0") : null;
  const nameMatches = q && !postcode ? [...listMembers({ house: "representatives", q }), ...listMembers({ house: "senate", q })] : [];
  const suburbs = q && !postcode ? searchSuburbs(q) : [];
  // Nothing matched exactly: offer suburbs that start with what was typed, e.g. "Ascot" -> "Ascot Vale".
  const suggestions =
    q && !postcode && suburbs.length === 0 && nameMatches.length === 0
      ? findSuburbs(parseSuburbQuery(q).name, { prefix: true, limit: 8 })
      : [];

  const house = sp.house === "senate" ? "senate" : "representatives";
  const parties = listParties(house);
  const party = parties.some((p) => p.party === sp.party) ? sp.party! : "";
  const members = listMembers({ house, party: party || undefined });
  const seats = parties.reduce((s, p) => s + p.n, 0);
  const browseHref = (next: Partial<Search>) => {
    const params = new URLSearchParams(
      Object.entries({ q, house: house === "senate" ? "senate" : "", party, ...next }).filter(([, v]) => v) as [string, string][],
    );
    return `/${params.size ? `?${params}` : ""}#browse`;
  };

  // Locations are only reported as the kind of search, and unmatched text could be a street address.
  const searchedFor = postcode ? "postcode" : suburbs.length > 0 ? "suburb" : nameMatches.length > 0 ? q : "no_match";

  return (
    <div className="space-y-14">
      {q && <TrackSearch area="home" term={searchedFor} />}
      <section aria-labelledby="find" className="max-w-4xl space-y-4">
        <p className="kicker">Federal Parliament · House of Representatives and Senate</p>
        <h1 id="find" className="serif text-[2.5rem] leading-[1.05] font-semibold sm:text-6xl lg:text-7xl">
          Who represents you?
        </h1>
        <p className="max-w-3xl text-lg text-ink-2 sm:text-xl">
          Enter your suburb or postcode to find your member of the House of Representatives and your senators, then see how they vote,
          what they&apos;ve declared and who has donated to their campaigns. Every figure links to its public source.
        </p>
        <form action="/" className="flex max-w-2xl flex-wrap gap-3 pt-2">
          <label className="sr-only" htmlFor="q">
            Suburb, postcode, name or electorate
          </label>
          <input
            id="q"
            name="q"
            defaultValue={q}
            placeholder="Suburb, postcode, name or electorate"
            autoComplete="address-level2"
            className="field min-h-13 min-w-0 flex-1 basis-64 text-lg"
          />
          <button className="btn-primary min-h-13 px-6 text-lg">Search</button>
        </form>
        <p className="flex flex-wrap gap-x-6 gap-y-1 pt-1">
          <Link href={FEATURED_ELECTION.href} className="link">{FEATURED_ELECTION.homeLabel} →</Link>
          <Link href="/donations" className="link">Explore political donations →</Link>
        </p>
      </section>

      {postcode && <PostcodeResult postcode={postcode} />}

      {suburbs.length === 1 && <SuburbResult suburb={suburbs[0]} />}
      {suburbs.length > 1 && <SuburbChoices name={suburbs[0].suburb} suburbs={suburbs} />}

      {nameMatches.length > 0 && (
        <section aria-labelledby="matches">
          <h2 id="matches" className="serif text-2xl font-semibold">Members matching &ldquo;{q}&rdquo;</h2>
          <MemberRows members={nameMatches} />
        </section>
      )}

      {q && !postcode && suburbs.length === 0 && nameMatches.length === 0 && (
        <section aria-labelledby="matches">
          <h2 id="matches" className="serif text-2xl font-semibold">Nothing matches &ldquo;{q}&rdquo;</h2>
          {suggestions.length > 0 ? (
            <>
              <p className="mt-2 text-ink-2">Did you mean one of these suburbs?</p>
              <SuburbLinks suburbs={suggestions} />
            </>
          ) : (
            <p className="mt-2 text-ink-2">
              Try your suburb, a postcode, a surname, or an electorate name such as &ldquo;Grayndler&rdquo;.
            </p>
          )}
        </section>
      )}

      <section id="browse" aria-labelledby="browse-heading" className="scroll-mt-4 space-y-5 border-t border-ink/80 pt-6">
        <div>
          <h2 id="browse-heading" className="serif text-3xl font-semibold">Browse all members</h2>
          <p className="mt-1 text-sm text-ink-2">Federal Parliament, current members only.</p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <SegmentedLinks
            active={house}
            options={[
              { key: "representatives", label: "House of Representatives", href: browseHref({ house: "", party: "" }) },
              { key: "senate", label: "Senate", href: browseHref({ house: "senate", party: "" }) },
            ]}
          />
          <form action="/#browse" className="flex flex-wrap items-end gap-2">
            {q && <input type="hidden" name="q" value={q} />}
            {house === "senate" && <input type="hidden" name="house" value="senate" />}
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-2">Party</span>
              <select name="party" defaultValue={party} className="field min-h-10">
                <option value="">All parties</option>
                {parties.map((p) => (
                  <option key={p.party} value={p.party}>
                    {partyName(p.party)} ({p.n})
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-secondary min-h-10 text-sm">Apply</button>
          </form>
        </div>

        <div>
          <h3 className="text-sm font-semibold">
            {house === "senate" ? "Senate" : "House of Representatives"} by party · {seats} seats
          </h3>
          <div className="mt-2">
            <StackedBar
              segments={parties.map((p) => ({
                key: p.party,
                value: p.n,
                color: partyColor(p.party),
                tip: `${partyName(p.party)}\n${p.n} seats (${((p.n / seats) * 100).toFixed(0)}%)`,
              }))}
            />
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {parties.map((p) => (
              <li key={p.party}>
                <PartyBadge name={p.party} /> <span className="text-ink-2 tabular">{p.n}</span>
              </li>
            ))}
          </ul>
        </div>

        <MemberRows members={members} caption={`${members.length} ${members.length === 1 ? "member" : "members"}${party ? ` · ${partyName(party)}` : ""}`} />
      </section>
    </div>
  );
}

/** Suburbs matching a search: "Ascot Vale VIC 3032", or a full ABS name such as "Richmond (Vic.)". */
function searchSuburbs(q: string): Suburb[] {
  const { name, state } = parseSuburbQuery(q);
  const found = findSuburbs(name, { state });
  // A suburb whose own name ends in something state-like, if there ever is one.
  return found.length === 0 && state ? findSuburbs(q) : found;
}

/** A name shared by several suburbs, such as Richmond: ask which one. */
function SuburbChoices({ name, suburbs }: { name: string; suburbs: Suburb[] }) {
  return (
    <section aria-labelledby="suburbs" className="border-t border-ink/80 pt-5">
      <h2 id="suburbs" className="serif text-2xl font-semibold sm:text-[1.75rem]">
        There are {suburbs.length} suburbs called {name}
      </h2>
      <p className="mt-1 text-ink-2">Choose yours to see who represents it.</p>
      <SuburbLinks suburbs={suburbs} />
    </section>
  );
}

function SuburbLinks({ suburbs }: { suburbs: Suburb[] }) {
  return (
    <ul className="mt-3 divide-y divide-rule border-y border-rule">
      {suburbs.map((s) => {
        const region = localityRegion(s.locality);
        return (
          <li key={s.locality} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
            <Link href={`/?q=${encodeURIComponent(s.locality)}`} className="font-medium link">
              {s.suburb}, {s.state}
              {region && <span className="font-normal text-ink-2"> ({region})</span>}
            </Link>
            <span className="text-sm text-ink-2">
              {s.electorates.includes(",") ? "Electorates" : "Electorate"} of {s.electorates}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Compact, scannable member list: name, seat, party and participation. */
function MemberRows({ members, caption }: { members: Person[]; caption?: string }) {
  return (
    <div className="mt-3">
      {caption && <p className="text-sm font-semibold">{caption}</p>}
      <p className="mb-2 text-xs text-ink-2">{PARTICIPATION_LABEL}: {PARTICIPATION_DEFINITION}</p>
      <ul className="divide-y divide-rule border-y border-rule">
        {members.map((m) => {
          const pct = participation(m.votes_attended, m.votes_possible);
          return (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto]">
              <Link href={`/members/${m.id}`} className="font-medium link">
                {`${m.first_name} ${m.last_name}`}
              </Link>
              <span className="col-start-1 row-start-2 text-sm text-ink-2 sm:col-start-2 sm:row-start-1">
                {m.house === "senate" ? `Senator for ${m.electorate}` : `Member for ${m.electorate}`}
              </span>
              <span className="row-span-2 flex flex-col items-end gap-0.5 text-right sm:row-span-1 sm:flex-row sm:items-center sm:gap-4">
                <PartyBadge name={m.party} />
                {pct !== null && (
                  <span className="text-xs text-ink-2 tabular">{pct.toFixed(0)}% recorded-vote participation</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
