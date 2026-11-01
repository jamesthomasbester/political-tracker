import { TrackOpen } from "@/components/Telemetry";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  electorateExists,
  electoratePostcodes,
  getAnnouncedCandidates,
  getElectionCandidates,
  latestElection,
  memberForElectorate,
} from "@/lib/queries";
import { formatDate, party, partyName, formatMargin, slugify } from "@/lib/format";
import { Callout, Card, Kicker, PageHeader, StatStrip, WithAside } from "@/components/ui";
import { CandidateList } from "@/components/CandidateList";
import { ElectionResultCard, finalTwo, marginLabel } from "@/components/ElectionResult";
import { ElectorateMap } from "@/components/ElectorateMap";

/** Left out of the build to stay within Amplify's size limit: each renders on first visit and is then cached until the next build. */
export function generateStaticParams() {
  return [];
}

export default async function ElectoratePage({ params }: { params: Promise<{ name: string }> }) {
  const name = decodeURIComponent((await params).name);
  if (!electorateExists(name)) notFound();

  const member = memberForElectorate(name);
  const postcodes = electoratePostcodes(name);
  const past = latestElection("final");
  const upcoming = latestElection("upcoming");
  const results = past ? getElectionCandidates(past.id, name) : [];
  const nominated = upcoming ? getElectionCandidates(upcoming.id, name) : [];
  const announced = getAnnouncedCandidates(name);
  const two = finalTwo(results);
  const margin = two.length === 2 ? two[0].tcp_pct! - 50 : null;
  const state = results[0]?.state;

  const candidates =
    nominated.length > 0
      ? nominated.map((c) => ({
          key: String(c.candidate_id),
          name: `${c.given_name} ${c.surname}`,
          party: c.party,
          person_id: c.person_id,
          sitting: !!c.sitting,
          status: "Nominated (AEC list)",
        }))
      : [
          ...(member
            ? [{ key: "sitting", name: `${member.first_name} ${member.last_name}`, party: member.party, person_id: member.id, sitting: true, note: "Sitting member, not yet confirmed as recontesting" }]
            : []),
          ...announced
            .filter((a) => a.person_id !== member?.id)
            .map((a) => ({
              key: a.name,
              name: a.name,
              party: a.party,
              person_id: a.person_id,
              status: "Announced, not yet nominated",
              note: (
                <>
                  Announced{a.announced ? ` ${formatDate(a.announced)}` : ""} · <a href={a.source_url} className="link">source</a>
                </>
              ),
            })),
        ];

  return (
    <div className="space-y-10">
      <TrackOpen type="electorate" label={name} />
      <PageHeader
        size="display"
        crumbs={[{ label: "Elections", href: "/elections" }, { label: "Federal electorates" }, { label: name }]}
        kicker={`Federal electorate · House of Representatives${state ? ` · ${state}` : ""}`}
        title={name}
        meta={
          <div className="pt-1">
            <Kicker>Current member</Kicker>
            <p className="mt-0.5 text-ink">
              {member ? (
                <>
                  <Link href={`/members/${member.id}`} className="link">
                    {member.first_name} {member.last_name}
                  </Link>
                  , {partyName(member.party)}
                </>
              ) : (
                "No current member found for this electorate."
              )}
            </p>
          </div>
        }
      />

      {past && two.length === 2 && (
        <StatStrip
          items={[
            {
              label: `Won at the ${past.name}`,
              value: party(two[0].party).short,
              note: `${two[0].given_name} ${two[0].surname}${two[0].sitting ? ", re-elected" : ", gained the seat"}`,
            },
            { label: "Margin after preferences", value: formatMargin(margin!), note: `A ${marginLabel(margin!)} seat` },
            {
              label: "Candidates next election",
              value: nominated.length > 0 ? String(nominated.length) : String(candidates.length),
              note: nominated.length > 0 ? "Official AEC list" : "Announced so far, including the sitting member",
            },
          ]}
        />
      )}

      <WithAside
        main={
          <>
            <Card
              title="Next federal election"
              subtitle={
                nominated.length > 0
                  ? `Official candidates for the ${upcoming!.name}, as declared by the AEC.`
                  : "Candidates publicly announced or preselected so far."
              }
            >
              <CandidateList items={candidates} />
              {nominated.length === 0 && announced.length === 0 && (
                <p className="mt-4 text-sm text-ink-2">No other candidates have been recorded for {name} yet.</p>
              )}
            </Card>
            <Card title={`Where ${name} is`}>
              <ElectorateMap
                src={`/boundaries/federal/${slugify(name)}.json`}
                name={name}
                boundary="Boundary used at the 2025 federal election, from the ABS."
              />
            </Card>
            {past && results.length > 0 && <ElectionResultCard title={`${past.name} result`} results={results} electionId={past.id} />}
          </>
        }
        aside={
          <>
            <Card title={<span className="text-lg">Postcodes in {name}</span>}>
              <p className="mb-3 text-sm text-ink-2">&ldquo;Part&rdquo; means the postcode is shared with other electorates.</p>
              <ul className="flex flex-wrap gap-2 text-sm tabular">
                {postcodes.map((p) => (
                  <li key={p.postcode}>
                    <Link href={`/?q=${p.postcode}`} className="inline-block rounded-md border border-line px-2 py-0.5 hover:border-accent">
                      {p.postcode}
                      {p.share < 0.95 && <span className="text-muted"> part</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            <Callout>
              The AEC publishes the official candidate list once nominations close, a few weeks before polling day.
              Candidates without a voting record link to their party&apos;s record instead.
            </Callout>
          </>
        }
      />
    </div>
  );
}
