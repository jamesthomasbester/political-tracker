import { clip, pageMeta } from "@/lib/seo";
import { TrackOpen } from "@/components/Telemetry";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPolicy, getPolicyDivisions, getPolicyMembers } from "@/lib/queries";
import { TVFY_CATEGORIES, capitalise, formatDate, houseLabel, positionLabel } from "@/lib/format";
import { BANDS, BandLegend, DataTable, PartyBadge, StackedBar, bandIndex } from "@/components/viz";
import { Eyebrow, SegmentedLinks } from "@/components/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ house?: string }> }) {
  const { id } = await params;
  const policy = getPolicy(Number(id));
  if (!policy) return {};
  const senate = (await searchParams).house === "senate";
  return pageMeta({
    title: `${capitalise(policy.name)}${senate ? ": senators" : ""} | How MPs vote`,
    description: clip(`How ${senate ? "senators" : "members of the House of Representatives"} have voted on this policy: ${capitalise(policy.description)}`),
    path: `/policies/${policy.id}${senate ? "?house=senate" : ""}`,
  });
}

export default async function PolicyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ house?: string }>;
}) {
  const { id } = await params;
  const house = (await searchParams).house === "senate" ? "senate" : "representatives";
  const policy = getPolicy(Number(id));
  if (!policy) notFound();

  const members = getPolicyMembers(policy.id, house);
  const divisions = getPolicyDivisions(policy.id);

  // Count members in each of They Vote For You's categories, per party. Members TVFY
  // says have "not enough votes" are counted separately, outside the bars.
  const band = (m: (typeof members)[number]) => (m.category ? (TVFY_CATEGORIES[m.category]?.band ?? null) : bandIndex(m.agreement));
  const byParty = new Map<string, number[]>();
  const notEnough = new Map<string, number>();
  for (const m of members) {
    const b = band(m);
    if (b === null) {
      notEnough.set(m.party, (notEnough.get(m.party) ?? 0) + 1);
      continue;
    }
    const counts = byParty.get(m.party) ?? BANDS.map(() => 0);
    counts[b]++;
    byParty.set(m.party, counts);
  }
  for (const p of notEnough.keys())
    if (!byParty.has(p))
      byParty.set(
        p,
        BANDS.map(() => 0),
      );
  const parties = [...byParty.entries()].sort((x, y) => sum(y[1]) - sum(x[1]));

  return (
    <div className="space-y-8">
      <TrackOpen type="policy" label={policy.name} />
      <header>
        <Eyebrow
          parts={[
            { label: "Policies", href: "/policies" },
            { label: `Federal Parliament${policy.provisional ? " · provisional policy" : ""}` },
          ]}
        />
        <h1 className="mt-3 serif text-[2rem] leading-tight font-semibold sm:text-5xl">{capitalise(policy.name)}</h1>
        <p className="mt-2 max-w-3xl text-ink-2">People who support this policy believe that {policy.description.replace(/\.$/, "")}.</p>
        <a href={`https://theyvoteforyou.org.au/policies/${policy.id}`} className="mt-2 inline-block text-sm link">
          View on They Vote For You →
        </a>
      </header>

      <section className="border-t border-ink/80 pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">How each party&apos;s members voted</h2>
          <SegmentedLinks
            active={house}
            options={(["representatives", "senate"] as const).map((h) => ({ key: h, label: houseLabel(h), href: `?house=${h}` }))}
          />
        </div>
        <p className="mt-2 mb-3 text-sm text-ink-2">
          Each bar is 100% of a party&apos;s current members in the {houseLabel(house)} whom They Vote For You places in one of its seven
          agreement groups for this policy (its own categories, shown as published). Bars show percentages of members, not vote totals; the
          number beside each bar is how many members that is. Members They Vote For You says haven&apos;t cast enough votes on the policy
          are counted separately, not in the bars.
        </p>
        <BandLegend />

        {parties.length === 0 ? (
          <p className="mt-4 text-sm text-ink-2">No current members of this chamber have voted on this policy.</p>
        ) : (
          <div className="mt-4 grid grid-cols-[minmax(110px,auto)_1fr_auto] items-center gap-x-4 gap-y-3">
            {parties.map(([name, counts]) => (
              <div key={name} className="contents">
                <PartyBadge name={name} />
                <StackedBar
                  segments={counts.map((n, i) => ({
                    key: BANDS[i].key,
                    value: n,
                    color: BANDS[i].color,
                    tip: `${name}\n${BANDS[i].label}: ${n} ${n === 1 ? "member" : "members"}`,
                  }))}
                />
                <span className="text-sm text-ink-2 tabular">
                  {sum(counts)} {sum(counts) === 1 ? "member" : "members"}
                  {notEnough.get(name) ? <span className="block text-xs">+{notEnough.get(name)} not enough votes</span> : null}
                </span>
              </div>
            ))}
          </div>
        )}

        {parties.length > 0 && (
          <DataTable summary="Party breakdown as a table (number of members in each group)">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-2">
                <tr className="border-b border-line">
                  <th className="py-1.5 pr-3 font-normal">Party</th>
                  {BANDS.map((b) => (
                    <th key={b.key} className="py-1.5 pr-3 text-right font-normal">
                      {b.label}
                    </th>
                  ))}
                  <th className="py-1.5 pr-3 text-right font-normal">Not enough votes</th>
                  <th className="py-1.5 text-right font-normal">Members in bar</th>
                </tr>
              </thead>
              <tbody>
                {parties.map(([name, counts]) => (
                  <tr key={name} className="border-b border-line">
                    <td className="py-1.5 pr-3">
                      <PartyBadge name={name} />
                    </td>
                    {counts.map((n, i) => (
                      <td key={i} className="py-1.5 pr-3 text-right">
                        {n}
                      </td>
                    ))}
                    <td className="py-1.5 pr-3 text-right">{notEnough.get(name) ?? 0}</td>
                    <td className="py-1.5 text-right font-semibold">{sum(counts)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTable>
        )}

        <DataTable summary={`All ${members.length} members, by agreement`}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="py-1 pr-4 font-normal">Member</th>
                <th className="py-1 pr-4 font-normal">Party</th>
                <th className="py-1 pr-4 font-normal">Position</th>
                <th className="py-1 text-right font-normal">Agreement</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id} className="border-b border-line">
                  <td className="py-1 pr-4">
                    <Link href={`/members/${m.id}`} className="hover:underline">
                      {`${m.first_name} ${m.last_name}`}
                    </Link>{" "}
                    <span className="text-muted">({m.electorate})</span>
                  </td>
                  <td className="py-1 pr-4">
                    <PartyBadge name={m.party} />
                  </td>
                  <td className="py-1 pr-4 text-ink-2">{positionLabel(m.category, m.agreement)}</td>
                  <td className="py-1 text-right tabular">{m.agreement.toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>
      </section>

      <section className="border-t border-ink/80 pt-5">
        <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">Votes that make up this policy</h2>
        <p className="mt-1 text-sm text-ink-2">
          The policy position on each vote. Strong votes count more towards a member&apos;s agreement score.
        </p>
        {/* Phones get one row per vote (date, chamber and position above the title); wider screens a table. */}
        <ul className="mt-3 divide-y divide-line border-y border-line text-sm sm:hidden">
          {divisions.map((d) => (
            <li key={d.id} className="py-2.5">
              <div className="flex justify-between gap-3 text-ink-2">
                <span className="tabular">
                  {formatDate(d.date)} · {d.house === "senate" ? "Senate" : "House"}
                </span>
                <span className="text-ink">
                  Policy: {d.policy_vote.startsWith("aye") ? "Aye" : "No"}
                  {d.policy_vote.endsWith("3") && <span className="text-muted"> (strong)</span>}
                </span>
              </div>
              <Link href={`/divisions/${d.id}`} className="mt-0.5 block hover:underline">
                {d.name}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-3 hidden overflow-x-auto sm:block">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-4 font-normal">Date</th>
                <th className="py-2 pr-4 font-normal">Chamber</th>
                <th className="py-2 pr-4 font-normal">Division</th>
                <th className="py-2 font-normal">Policy votes</th>
              </tr>
            </thead>
            <tbody>
              {divisions.map((d) => (
                <tr key={d.id} className="border-b border-line align-top">
                  <td className="py-2 pr-4 whitespace-nowrap text-ink-2 tabular">{formatDate(d.date)}</td>
                  <td className="py-2 pr-4 whitespace-nowrap text-ink-2">{d.house === "senate" ? "Senate" : "House"}</td>
                  <td className="py-2 pr-4">
                    <Link href={`/divisions/${d.id}`} className="hover:underline">
                      {d.name}
                    </Link>
                  </td>
                  <td className="py-2 whitespace-nowrap">
                    {d.policy_vote.startsWith("aye") ? "Aye" : "No"}
                    {d.policy_vote.endsWith("3") && <span className="text-muted"> (strong)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function sum(xs: number[]) {
  return xs.reduce((s, x) => s + x, 0);
}
