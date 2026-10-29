import Link from "next/link";
import { listMembers, listParties, type Person } from "@/lib/queries";
import { PostcodeResult } from "@/components/PostcodeResult";
import { PARTICIPATION_DEFINITION, PARTICIPATION_LABEL, partyName, participation } from "@/lib/format";
import { PartyBadge, StackedBar, partyColor } from "@/components/viz";
import { SegmentedLinks } from "@/components/ui";

export const dynamic = "force-dynamic";

type Search = { q?: string; house?: string; party?: string };

export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  // 3-digit NT postcodes are often typed without the leading zero.
  const postcode = /^\d{3,4}$/.test(q) ? q.padStart(4, "0") : null;
  const nameMatches = q && !postcode ? [...listMembers({ house: "representatives", q }), ...listMembers({ house: "senate", q })] : [];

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

  return (
    <div className="space-y-14">
      <section aria-labelledby="find" className="max-w-4xl space-y-4">
        <p className="kicker">Federal Parliament · House of Representatives and Senate</p>
        <h1 id="find" className="serif text-[2.5rem] leading-[1.05] font-semibold sm:text-6xl lg:text-7xl">
          Who represents you?
        </h1>
        <p className="max-w-3xl text-lg text-ink-2 sm:text-xl">
          Enter your postcode to find your member of the House of Representatives and your senators, then see how they vote,
          what they&apos;ve declared and who has donated to their campaigns. Every figure links to its public source.
        </p>
        <form action="/" className="flex max-w-2xl flex-wrap gap-3 pt-2">
          <label className="sr-only" htmlFor="q">
            Postcode, name or electorate
          </label>
          <input
            id="q"
            name="q"
            defaultValue={q}
            placeholder="Postcode, name or electorate, e.g. 3040"
            autoComplete="postal-code"
            className="field min-h-13 min-w-0 flex-1 basis-64 text-lg"
          />
          <button className="btn-primary min-h-13 px-6 text-lg">Search</button>
        </form>
      </section>

      {postcode && <PostcodeResult postcode={postcode} />}

      {q && !postcode && (
        <section aria-labelledby="matches">
          <h2 id="matches" className="serif text-2xl font-semibold">
            {nameMatches.length === 0 ? `No current members match “${q}”` : `Members matching “${q}”`}
          </h2>
          {nameMatches.length === 0 ? (
            <p className="mt-2 text-ink-2">Try a postcode, a surname, or an electorate name such as &ldquo;Grayndler&rdquo;.</p>
          ) : (
            <MemberRows members={nameMatches} />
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
                {m.first_name} {m.last_name}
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
