import Link from "next/link";
import { listMembers, listParties } from "@/lib/queries";
import { PostcodeResult } from "@/components/PostcodeResult";
import { partyName } from "@/lib/format";
import { PartyBadge, StackedBar, partyColor } from "@/components/viz";

export const dynamic = "force-dynamic";

type Search = { q?: string; house?: string; party?: string };

export default async function MembersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  // 3-digit NT postcodes are often typed without the leading zero.
  const postcode = /^\d{3,4}$/.test(q) ? q.padStart(4, "0") : null;
  const house = sp.house === "senate" ? "senate" : "representatives";
  const members = listMembers({ house, q: q || undefined, party: sp.party || undefined });
  const parties = listParties(house);
  const seats = parties.reduce((s, p) => s + p.n, 0);

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-semibold">Who represents you, and how do they vote?</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          Enter your postcode to find your federal member and senators, then see their voting record, where they stand on
          policy issues, and how they compare with other members.
        </p>
      </section>

      <form className="card flex flex-wrap items-end gap-3 p-4" action="/">
        <label className="flex min-w-60 flex-1 flex-col gap-1 text-sm">
          <span className="text-ink-2">Postcode, name or electorate</span>
          <input
            name="q"
            defaultValue={sp.q}
            placeholder="e.g. 2000, Grayndler or Albanese"
            inputMode="search"
            className="rounded-md border border-line bg-page px-3 py-2 text-base"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Chamber</span>
          <select name="house" defaultValue={house} className="rounded-md border border-line bg-page px-3 py-2 text-base">
            <option value="representatives">House of Representatives</option>
            <option value="senate">Senate</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Party</span>
          <select name="party" defaultValue={sp.party ?? ""} className="rounded-md border border-line bg-page px-3 py-2 text-base">
            <option value="">All parties</option>
            {parties.map((p) => (
              <option key={p.party} value={p.party}>
                {partyName(p.party)} ({p.n})
              </option>
            ))}
          </select>
        </label>
        <button className="rounded-md bg-accent px-4 py-2 font-medium text-surface">Search</button>
      </form>

      {postcode ? (
        <PostcodeResult postcode={postcode} />
      ) : (
        <>
          <section className="card p-4">
            <h2 className="text-sm font-medium">
              {house === "senate" ? "Senate" : "House of Representatives"} by party · {seats} seats
            </h2>
            <div className="mt-3">
              <StackedBar
                segments={parties.map((p) => ({
                  key: p.party,
                  value: p.n,
                  color: partyColor(p.party),
                  tip: `${partyName(p.party)}\n${p.n} seats (${((p.n / seats) * 100).toFixed(0)}%)`,
                }))}
              />
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              {parties.map((p) => (
                <li key={p.party} className="text-sm">
                  <PartyBadge name={p.party} /> <span className="text-muted tabular">{p.n}</span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="mb-3 text-sm text-ink-2">
              {members.length} {members.length === 1 ? "member" : "members"}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {members.map((m) => {
                const attendance = m.votes_possible ? (m.votes_attended! / m.votes_possible) * 100 : null;
                return (
                  <li key={m.id}>
                    <Link
                      href={`/members/${m.id}`}
                      className="card block p-4 transition-colors hover:border-accent"
                      style={{ borderLeft: `4px solid ${partyColor(m.party)}` }}
                    >
                      <div className="font-medium">
                        {m.first_name} {m.last_name}
                      </div>
                      <div className="text-sm text-ink-2">
                        {house === "senate" ? `Senator for ${m.electorate}` : `Member for ${m.electorate}`}
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <PartyBadge name={m.party} />
                        {attendance !== null && (
                          <span className="text-xs text-muted tabular">{attendance.toFixed(0)}% attendance</span>
                        )}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {members.length === 0 && (
              <p className="card p-6 text-ink-2">
                No current members match your search.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
