import { pageMeta } from "@/lib/seo";
import { TrackOpen } from "@/components/Telemetry";
import { notFound } from "next/navigation";
import { listMembers, partyNamesInParliament, partyPolicyPositions } from "@/lib/queries";
import { hasPartyRecord, party, partySlug, partyName } from "@/lib/format";
import { MemberLink, PartyBadge } from "@/components/viz";
import { PolicyRecord } from "@/components/PolicyRecord";
import { Card, Eyebrow, StatStrip } from "@/components/ui";

/** Every party with a record is prerendered at each nightly build. */
export function generateStaticParams() {
  const slugs = partyNamesInParliament().filter(hasPartyRecord).map(partySlug);
  return [...new Set(slugs)].map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const names = partyNamesInParliament().filter((n) => hasPartyRecord(n) && partySlug(n) === slug);
  if (names.length === 0) return {};
  const name = partyName(names[0]);
  return pageMeta({
    title: `${name} voting record`,
    description: `How ${name} members of Federal Parliament vote on each policy, on average, with the current MPs and senators for the party.`,
    path: `/parties/${slug}`,
  });
}

export default async function PartyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // A party can appear under several names (e.g. "Liberal National Party" in each chamber).
  const names = partyNamesInParliament().filter((n) => hasPartyRecord(n) && partySlug(n) === slug);
  if (names.length === 0) notFound();

  const members = names.flatMap((n) => listMembers({ party: n }));
  const reps = members.filter((m) => m.house === "representatives");
  const senators = members.filter((m) => m.house === "senate");
  const positions = partyPolicyPositions(names);

  return (
    <div className="space-y-8">
      <TrackOpen type="party" label={party(names[0]).short} />
      <header>
        <Eyebrow parts={[{ label: "Parties" }, { label: party(names[0]).short }]} />
        <h1 className="mt-3 serif text-[2rem] leading-tight font-semibold sm:text-5xl">{party(names[0]).short}</h1>
        <div className="mt-2">
          <PartyBadge name={names[0]} full />
        </div>
        <p className="mt-2 text-ink-2">
          {reps.length} {reps.length === 1 ? "member" : "members"} of the House · {senators.length}{" "}
          {senators.length === 1 ? "senator" : "senators"}
        </p>
      </header>

      <section className="border-t border-ink/80 pt-5">
        <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">How this party&apos;s parliamentarians vote</h2>
        <p className="mt-1 mb-4 text-sm text-ink-2">
          The average agreement of the party&apos;s current MPs and senators with each policy, counting only those with
          a voting record on it (at least 3). New candidates have no record of their own, so this is the best guide to
          how they would be expected to vote. Parties usually vote as a bloc.
        </p>
        {positions.length > 0 ? (
          <PolicyRecord
            items={positions.map((p) => ({
              policy_id: p.policy_id,
              name: p.name,
              agreement: p.agreement,
              note: `Average of ${p.members} parliamentarians`,
            }))}
          />
        ) : (
          <p className="text-sm text-ink-2">Not enough members with voting records to summarise this party.</p>
        )}
      </section>

      <section className="border-t border-ink/80 pt-5">
        <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">Current parliamentarians</h2>
        <ul className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {members.map((m) => (
            <li key={m.id}>
              <MemberLink id={m.id} first={m.first_name} last={m.last_name} />{" "}
              <span className="text-muted">
                {m.house === "senate" ? `Senator, ${m.electorate}` : m.electorate}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
