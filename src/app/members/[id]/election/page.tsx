import { clip, pageMeta } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAnnouncedCandidates, getElectionCandidates, getPerson, getPersonElectionResult, latestElection } from "@/lib/queries";
import { party, formatMargin } from "@/lib/format";
import { Callout, Card, RowList, StatStrip, WithAside } from "@/components/ui";
import { ElectionResultCard, finalTwo, marginLabel } from "@/components/ElectionResult";
import { PartyBadge } from "@/components/viz";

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
    title: `${name} election result`,
    description: clip(`How ${name}, ${role}, fared at the last federal election: first preferences, the result after preferences and the margin. Source: the AEC.`),
    path: `/members/${person.id}/election`,
  });
}

export default async function MemberElectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const person = getPerson(Number(id));
  if (!person) notFound();

  const result = getPersonElectionResult(person.id);
  if (!result) {
    return (
      <Card>
        <p className="text-ink-2">
          {person.house === "senate"
            ? "Senate election results aren't loaded yet. This tab currently covers House of Representatives seats."
            : "No result is loaded for this member. They may have been elected at a by-election: only the 2025 federal general election is in the data loaded here, so this isn't evidence they weren't elected."}
        </p>
      </Card>
    );
  }

  const { me } = result;
  const results = getElectionCandidates(me.election_id, me.electorate);
  const two = finalTwo(results);
  const myTcp = two.find((c) => c.candidate_id === me.candidate_id);
  const other = two.find((c) => c.candidate_id !== me.candidate_id);
  const margin = myTcp ? Math.abs(myTcp.tcp_pct! - 50) : null;
  const announced = getAnnouncedCandidates(me.electorate);
  const upcoming = latestElection("upcoming");
  const nominated = upcoming ? getElectionCandidates(upcoming.id, me.electorate) : [];
  const electoratePage = `/electorates/${encodeURIComponent(me.electorate)}`;

  return (
    <div className="space-y-6">
      <StatStrip
        items={[
          {
            label: "First preferences",
            value: `${me.first_pct?.toFixed(1)}%`,
            note: `${me.first_votes?.toLocaleString()} votes${me.first_swing !== null ? ` · ${me.first_swing >= 0 ? "+" : ""}${me.first_swing.toFixed(1)} pts swing` : ""}`,
          },
          {
            label: "After preferences",
            value: myTcp ? `${myTcp.tcp_pct!.toFixed(1)}%` : "—",
            note: other ? `Against ${other.given_name} ${other.surname} (${party(other.party).short})` : "Not in the final two",
          },
          {
            label: me.elected ? "Winning margin" : "Lost by",
            value: margin === null ? "—" : formatMargin(margin),
            note: margin === null ? undefined : `A ${marginLabel(margin)} seat`,
          },
        ]}
      />

      <WithAside
        main={<ElectionResultCard title={`How ${me.electorate} voted · ${me.election_name}`} results={results} electionId={me.election_id} />}
        aside={
          <Card title={<span className="text-lg">Next election in {me.electorate}</span>}>
            {nominated.length > 0 ? (
              <p className="text-sm text-ink-2">{nominated.length} official candidates. See the electorate page for all of them.</p>
            ) : announced.length > 0 ? (
              <RowList>
                {announced.map((a) => (
                  <li key={a.name} className="py-3 first:pt-0">
                    <div className="font-medium">{a.name}</div>
                    <PartyBadge name={a.party} />
                  </li>
                ))}
              </RowList>
            ) : (
              <p className="text-sm text-ink-2">No candidates announced yet.</p>
            )}
            <Link href={electoratePage} className="mt-4 inline-block text-sm link">
              Candidates and postcodes for {me.electorate} →
            </Link>
            <div className="mt-4">
              <Callout>
                The official candidate list is published by the AEC once nominations close, a few weeks before polling
                day.
              </Callout>
            </div>
          </Card>
        }
      />
    </div>
  );
}
