import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson, getPolicyPositions, getPolicyVotes, getRecentVotes, type PolicyVote } from "@/lib/queries";
import { pct, shortDate, splitDivisionName } from "@/lib/format";
import { Callout, Card, Chip, RowList, StatStrip, WithAside } from "@/components/ui";
import { PolicyRecord } from "@/components/PolicyRecord";

export const dynamic = "force-dynamic";

export default async function VotingRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const person = getPerson(Number(id));
  if (!person) notFound();

  const positions = getPolicyPositions(person.id).filter((p) => p.voted && p.agreement !== null);
  const votesByPolicy = new Map<number, PolicyVote[]>();
  for (const v of getPolicyVotes(person.id)) {
    votesByPolicy.set(v.policy_id, [...(votesByPolicy.get(v.policy_id) ?? []), v]);
  }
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

  return (
    <div className="space-y-6">
      {person.votes_possible !== null && (
        <StatStrip
          items={[
            {
              label: "Recorded-vote participation",
              value: pct(person.votes_possible ? (attended / person.votes_possible) * 100 : null),
              note: `${attended.toLocaleString()} of ${person.votes_possible.toLocaleString()} eligible divisions`,
            },
            canRebel
              ? {
                  label: "Voted with party majority",
                  value: pct(attended ? (withParty / attended) * 100 : null, withParty === attended ? 0 : 1),
                  note: `${withParty.toLocaleString()} of ${attended.toLocaleString()} votes cast`,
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

      <WithAside
        main={
          <Card title="How they voted on policies" subtitle="Each policy groups related votes. Select a count to see the votes behind it.">
            {positions.length > 0 ? (
              <PolicyRecord
                items={positions.map((p) => ({
                  policy_id: p.policy_id,
                  name: p.name,
                  agreement: p.agreement!,
                  votes: votesByPolicy.get(p.policy_id),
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
                  const rebelled = canRebel && v.party_majority && v.party_majority !== v.vote;
                  return (
                    <li key={v.id} className="py-4 first:pt-0">
                      <div className="flex flex-wrap gap-1.5">
                        <Chip tone="accent">
                          {shortDate(v.date)} · Voted {v.vote === "aye" ? "Aye" : "No"}
                        </Chip>
                        {rebelled && <Chip tone="warn">Against party</Chip>}
                      </div>
                      <Link href={`/divisions/${v.id}`} className="mt-2 block leading-snug hover:underline">
                        {title}
                      </Link>
                      <p className="mt-0.5 text-sm text-ink-2">
                        {[stage, passed ? "Passed" : "Not passed", v.others > 0 && `+${v.others} other ${v.others === 1 ? "vote" : "votes"} that day`]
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
    </div>
  );
}
