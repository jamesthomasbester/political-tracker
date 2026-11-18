import { clip, pageMeta } from "@/lib/seo";
import { divisionOutcome } from "@/lib/division-outcome";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCareer, getPerson, getPolicyPositions, getPolicyVotes, getRecentVotes, officialProfileUrl, type PolicyVote } from "@/lib/queries";
import { PARTICIPATION_DEFINITION, formatDate, pct, shortDate, splitDivisionName } from "@/lib/format";
import topicData from "../../../../data/policy-topics.json";
import { Callout, Card, Chip, RowList, StatStrip, WithAside } from "@/components/ui";
import { PolicyRecord } from "@/components/PolicyRecord";
import { Career } from "@/components/Career";

/** At about 1 MB of build output per member these would make the build slow and the image large, so each renders on first visit and is then cached until the next build. */
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const person = getPerson(Number((await params).id));
  if (!person) return {};
  const name = `${person.first_name} ${person.last_name}`;
  const role = person.house === "senate" ? `Senator for ${person.electorate}` : `Member for ${person.electorate}`;
  return pageMeta({
    title: `${name} voting record | ${role}`,
    description: clip(`How ${name}, ${role}, has voted in Federal Parliament: policy positions, recent divisions and votes against their party, with a link to every source.`),
    path: `/members/${person.id}`,
  });
}

export default async function VotingRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const person = getPerson(Number(id));
  if (!person) notFound();

  const positions = getPolicyPositions(person.id).filter((p) => p.voted && p.agreement !== null);
  const votesByPolicy = new Map<number, PolicyVote[]>();
  const policyVotes = getPolicyVotes(person.id);
  for (const v of policyVotes) {
    votesByPolicy.set(v.policy_id, [...(votesByPolicy.get(v.policy_id) ?? []), v]);
  }
  const counted = policyVotes.filter((v) => v.vote !== null).map((v) => v.date).sort();
  const topics = topicData.assignments as Record<string, string>;
  // A bill often gets several divisions in a day; show each bill once, at its latest stage.
  const recent: (ReturnType<typeof getRecentVotes>[number] & { others: number })[] = [];
  for (const v of getRecentVotes(person.id, 60)) {
    const prev = recent.find((r) => r.date === v.date && splitDivisionName(r.name).title === splitDivisionName(v.name).title);
    if (prev) prev.others++;
    else if (recent.length < 7) recent.push({ ...v, others: 0 });
  }

  // Independents have no party line to break.
  const canRebel = !/independent/i.test(person.party);
  const attended = person.votes_attended ?? 0;
  const withParty = attended - (person.rebellions ?? 0);
  const profile = officialProfileUrl(person.id);

  return (
    <div className="space-y-6">
      {person.votes_possible !== null && (
        <StatStrip
          items={[
            {
              label: "Recorded-vote participation",
              value: pct(person.votes_possible ? (attended / person.votes_possible) * 100 : null),
              note: `${attended.toLocaleString()} of ${person.votes_possible.toLocaleString()} eligible divisions, full record`,
            },
            canRebel
              ? {
                  label: "Voted with party majority",
                  value: pct(attended ? (withParty / attended) * 100 : null, withParty === attended ? 0 : 1),
                  note: `${withParty.toLocaleString()} of ${attended.toLocaleString()} votes cast, full record`,
                }
              : { label: "Voted with party majority", value: "—", note: "Independent: no party line" },
            {
              label: "Policy record available",
              value: `${positions.length} policies`,
              note: "Coverage varies by policy",
            },
          ]}
        />
      )}
      {person.votes_possible !== null && (
        <p className="-mt-3 text-xs text-ink-2">
          Recorded-vote participation: {PARTICIPATION_DEFINITION} &ldquo;Voted with party majority&rdquo; counts votes where they voted
          the same way as most members of their party.
        </p>
      )}

      <WithAside
        main={
          <Card
            title="How they voted on policies"
            subtitle={
              <>
                Each policy groups related divisions. Counts are this member&apos;s recorded votes
                {counted.length ? ` from ${formatDate(counted[0])} to ${formatDate(counted[counted.length - 1])}` : ""}; the score is
                They Vote For You&apos;s weighted agreement across all years. A voting record shows how someone voted, not
                necessarily what they personally believe.
              </>
            }
          >
            {positions.length > 0 ? (
              <PolicyRecord
                items={positions.map((p) => ({
                  policy_id: p.policy_id,
                  name: p.name,
                  agreement: p.agreement!,
                  category: p.category,
                  topic: topics[String(p.policy_id)] ?? null,
                  votes: votesByPolicy.get(p.policy_id) ?? [],
                }))}
              />
            ) : (
              <p className="text-sm text-ink-2">No policy voting record yet.</p>
            )}
          </Card>
        }
        aside={
          <Card title={<span className="text-lg">Recent recorded votes</span>}>
            {recent.length === 0 ? (
              <p className="text-sm text-ink-2">No recorded votes loaded.</p>
            ) : (
              <RowList>
                {recent.map((v) => {
                  const { title, stage } = splitDivisionName(v.name);
                  const passed = (v.aye_votes ?? 0) > (v.no_votes ?? 0);
                  // Compared with party colleagues at the time; ties, independents and presiding officers aren't flagged.
                  const rebelled = v.line.status === "against";
                  return (
                    <li key={v.id} className="py-4 first:pt-0">
                      <div className="flex flex-wrap gap-1.5">
                        <Chip>
                          {shortDate(v.date)} · Voted {v.vote === "aye" ? "Aye" : "No"}
                        </Chip>
                        {rebelled && <Chip tone="warn">Voted differently from most party colleagues</Chip>}
                      </div>
                      <Link href={`/divisions/${v.id}`} className="mt-2 block leading-snug hover:underline">
                        {title}
                      </Link>
                      <p className="mt-0.5 text-sm text-ink-2">
                        {[stage, divisionOutcome(v).label, v.others > 0 && `+${v.others} other ${v.others === 1 ? "vote" : "votes"} that day`]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </li>
                  );
                })}
              </RowList>
            )}
            <div className="mt-4">
              <Callout>
                Participation covers recorded divisions, not all parliamentary work. Many decisions pass without a
                recorded vote.
              </Callout>
            </div>
          </Card>
        }
      />

      {person.votes_possible !== null && profile && (
        <Card title={`Contact ${person.first_name} ${person.last_name}`}>
          <p className="text-ink-2">
            Office addresses, phone numbers and the best way to get in touch are on their{" "}
            <a className="link" href={profile}>
              official Parliament of Australia profile<span aria-hidden> ↗</span>
            </a>
            .
          </p>
        </Card>
      )}

      <Career {...getCareer(person.id)} />
    </div>
  );
}
