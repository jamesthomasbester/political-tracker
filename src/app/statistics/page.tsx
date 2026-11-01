import { pageMeta } from "@/lib/seo";
import Link from "next/link";
import { donationYears } from "@/lib/donation-rankings";
import { fyLabel } from "@/lib/donations";
import { formatDate, hasPartyRecord, houseLabel, money, partyName, partySlug } from "@/lib/format";
import {
  LATEST_ELECTION,
  agreement,
  cohesion,
  divisionCount,
  donationsByParty,
  participationThisParliament,
  rebels,
  seats,
  type Cohesion,
  type House,
} from "@/lib/statistics";
import { BarList, Callout, PageHeader, StatStrip } from "@/components/ui";
import { PartyBadge } from "@/components/viz";
import { AgreementGrid, ParticipationStrips, SeatDots, participationRows, withShare } from "@/components/StatCharts";

const HOUSES: House[] = ["representatives", "senate"];
const chamber = (h: House) => (h === "senate" ? "Senate" : "House of Representatives");

export const metadata = pageMeta({
  title: "Australian Parliament statistics",
  description: "Who sits in Federal Parliament and how they vote: charts with table alternatives on parties, participation, rebellions, tenure and political donations.",
  path: "/statistics",
});

export default function StatisticsPage() {
  const since = formatDate(LATEST_ELECTION.date);
  const parties = cohesion();
  const withVotes = parties.reduce((s, p) => s + p.with, 0);
  const allVotes = parties.reduce((s, p) => s + p.votes, 0);
  const rebelCount = parties.reduce((s, p) => s + p.rebels, 0);
  const memberCount = parties.reduce((s, p) => s + p.members, 0);
  const topRebels = rebels(12);
  const fy = donationYears()[0];
  const money_ = fy ? donationsByParty(fy).slice(0, 10) : [];

  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Statistics"
        title="Parliament by party"
        lede={`How each party's members vote, which parties vote together, and who funds them. Voting figures cover this parliament: every recorded vote since the ${LATEST_ELECTION.name} on ${since}.`}
      />

      <StatStrip
        items={[
          {
            label: "Recorded votes this parliament",
            value: (divisionCount("representatives") + divisionCount("senate")).toLocaleString("en-AU"),
            note: `${divisionCount("representatives")} in the House, ${divisionCount("senate")} in the Senate`,
          },
          {
            label: "Votes cast with the party majority",
            value: withShare(withVotes, allVotes),
            note: `${(allVotes - withVotes).toLocaleString("en-AU")} of ${allVotes.toLocaleString("en-AU")} party members' votes went the other way`,
          },
          {
            label: "Members who voted against their party",
            value: String(rebelCount),
            note: `of ${memberCount} party members, at least once`,
          },
        ]}
      />

      <section aria-labelledby="seats-h" className="border-t border-ink/80 pt-5">
        <h2 id="seats-h" className="serif text-3xl font-semibold">
          Seats
        </h2>
        <p className="mt-1 text-sm text-ink-2">Current members, one dot per seat.</p>
        <div className="mt-5 grid gap-10 lg:grid-cols-2">
          {HOUSES.map((h) => (
            <div key={h} className="min-w-0">
              <h3 className="mb-3 text-xl font-semibold">{chamber(h)}</h3>
              <SeatDots groups={seats(h)} caption={`Seats in the ${chamber(h)} by party`} />
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="cohesion-h" className="border-t border-ink/80 pt-5">
        <h2 id="cohesion-h" className="serif text-3xl font-semibold">
          How often members vote with their party
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">
          The share of votes cast by each party&apos;s members that went the same way as most of their party colleagues in that division.
          Australian parties almost always vote as a bloc, so differences are small: what matters is the number of votes that went the other
          way.
        </p>
        <div className="mt-5 grid gap-10 lg:grid-cols-2">
          {HOUSES.map((h) => (
            <div key={h} className="min-w-0">
              <h3 className="text-xl font-semibold">{chamber(h)}</h3>
              <CohesionList rows={parties.filter((p) => p.house === h)} />
            </div>
          ))}
        </div>

        <h3 className="mt-10 text-xl font-semibold">Who voted differently most often</h3>
        <p className="mt-0.5 mb-4 max-w-3xl text-sm text-ink-2">
          Members ranked by the number of votes this parliament that went against most of their party colleagues. Free (conscience) votes
          look the same in the record, so this isn&apos;t always defiance of a party position.
        </p>
        {topRebels.length > 0 ? (
          <div className="max-w-3xl">
            <BarList
              items={topRebels.map((r) => ({
                key: `${r.id}-${r.party}`,
                label: `${r.first_name} ${r.last_name}`,
                href: `/members/${r.id}`,
                value: r.against,
                display: `${r.against} ${r.against === 1 ? "vote" : "votes"}`,
                sub: (
                  <span className="inline-flex flex-wrap items-center gap-x-2">
                    <PartyBadge name={r.party} /> <span>{houseLabel(r.house)}</span>
                  </span>
                ),
                subRight: `of ${r.votes.toLocaleString("en-AU")} cast`,
                tip: `${r.first_name} ${r.last_name}\n${r.against} of ${r.votes} votes against most party colleagues`,
              }))}
            />
          </div>
        ) : (
          <p className="text-sm text-ink-2">No member has voted against most of their party colleagues this parliament.</p>
        )}
      </section>

      <section aria-labelledby="agree-h" className="border-t border-ink/80 pt-5">
        <h2 id="agree-h" className="serif text-3xl font-semibold">
          Which parties vote together
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">
          How often the majority of one party voted the same way as the majority of another, across divisions where both voted. Parties with
          at least two members in the chamber.
        </p>
        <div className="mt-5 grid gap-10 xl:grid-cols-2">
          {HOUSES.map((h) => (
            <div key={h} className="min-w-0">
              <h3 className="mb-3 text-xl font-semibold">{chamber(h)}</h3>
              <AgreementGrid data={agreement(h)} caption={`How often parties voted the same way in the ${chamber(h)}`} />
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="participation-h" className="border-t border-ink/80 pt-5">
        <h2 id="participation-h" className="serif text-3xl font-semibold">
          Voting participation
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">
          Each dot is a current member: the share of this parliament&apos;s divisions in their chamber, held while they were serving, that
          they voted in. The upright line marks each party&apos;s median. Not voting isn&apos;t the same as being absent: members can be
          paired, on leave, or away on ministerial duty, and the Prime Minister and ministers often vote less.
        </p>
        <div className="mt-5 grid gap-10 lg:grid-cols-2">
          {HOUSES.map((h) => (
            <div key={h} className="min-w-0">
              <h3 className="mb-3 text-xl font-semibold">{chamber(h)}</h3>
              <ParticipationStrips
                rows={participationRows(participationThisParliament(h))}
                caption={`Voting participation in the ${chamber(h)} this parliament, by party`}
              />
            </div>
          ))}
        </div>
      </section>

      {money_.length > 0 && fy && (
        <section aria-labelledby="money-h" className="border-t border-ink/80 pt-5">
          <h2 id="money-h" className="serif text-3xl font-semibold">
            Donations to each party, {fyLabel(fy)}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">
            Donations declared by each party, with every state and federal branch added together. Gifts from other parties and their
            associated entities are left out, so money moved between branches isn&apos;t counted twice. More in{" "}
            <Link href={`/donations?year=${fy}`} className="link">
              Donations
            </Link>
            .
          </p>
          <div className="mt-5 max-w-3xl">
            <BarList
              items={money_.map((p) => ({
                key: p.key,
                label: p.label,
                value: p.value,
                display: money(p.value, true),
                color: p.color,
                sub: `${p.donors.toLocaleString("en-AU")} ${p.donors === 1 ? "donor" : "donors"}`,
                subRight: p.branches > 1 ? `${p.branches} branches` : undefined,
                tip: `${p.label}\n${money(p.value)} from ${p.donors} ${p.donors === 1 ? "donor" : "donors"}`,
              }))}
            />
          </div>
        </section>
      )}

      <Callout>
        <p className="font-semibold">How these are worked out</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
          <li>
            Votes are recorded divisions from{" "}
            <a className="link" href="https://theyvoteforyou.org.au">
              They Vote For You
            </a>
            . Most decisions in parliament pass &ldquo;on the voices&rdquo; without a recorded vote, so they aren&apos;t counted.
          </li>
          <li>
            Each vote is grouped by the member&apos;s party at the time. &ldquo;The party majority&rdquo; is how most of their party
            colleagues voted in that division, not counting the member themselves; if colleagues were evenly split there is no majority and
            the vote is left out. Independents and presiding officers have no party to vote with.
          </li>
          <li>
            The Liberal National Party of Queensland and the Country Liberal Party are recorded as their own parties, though in Canberra
            their members sit with the Liberals or the Nationals.
          </li>
          <li>Donations are from the AEC Transparency Register, as declared by the parties in their annual returns.</li>
        </ul>
      </Callout>
    </div>
  );
}

function CohesionList({ rows }: { rows: Cohesion[] }) {
  return (
    <ul className="mt-3 divide-y divide-rule">
      {rows.map((p) => (
        <li key={p.party} className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            {hasPartyRecord(p.party) ? (
              <Link href={`/parties/${partySlug(p.party)}`} className="link font-medium">
                {partyName(p.party)}
              </Link>
            ) : (
              <span className="font-medium">{partyName(p.party)}</span>
            )}
            <p className="mt-0.5 text-sm text-ink-2">
              {p.against === 0
                ? `No votes against the party majority, from ${p.members} members`
                : `${p.against.toLocaleString("en-AU")} of ${p.votes.toLocaleString("en-AU")} votes went the other way, by ${p.rebels} of ${p.members} members`}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="serif text-3xl font-semibold tabular">{withShare(p.with, p.votes)}</div>
            <PartyBadge name={p.party} />
          </div>
        </li>
      ))}
    </ul>
  );
}
