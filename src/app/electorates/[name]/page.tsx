import { TrackOpen } from "@/components/Telemetry";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import {
  canonicalElectorateName,
  electorateExists,
  electoratePostcodes,
  getAnnouncedCandidates,
  getElectionCandidates,
  latestElection,
  memberForElectorate,
} from "@/lib/queries";
import { formatDate, party, partyName, formatMargin, slugify } from "@/lib/format";
import { Callout, Card, Kicker, PageHeader, ReportCorrection, StatStrip, WithAside } from "@/components/ui";
import { CandidateList } from "@/components/CandidateList";
import { ElectionResultCard, finalTwo, marginLabel } from "@/components/ElectionResult";
import { ElectorateMap } from "@/components/ElectorateMap";
import { federalCandidacy } from "@/lib/candidacy";
import { pageMeta } from "@/lib/seo";

/** Left out of the build to keep it quick and the image small: each renders on first visit and is then cached until the next build. */
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  const name = decodeURIComponent((await params).name);
  if (!electorateExists(name)) return {};
  const past = latestElection("final");
  const member = memberForElectorate(name);
  const year = past?.date?.slice(0, 4);
  return pageMeta({
    title: `${name} federal electorate | MP${year ? ` and ${year} election results` : ""}`,
    description: `${name} in the House of Representatives: ${member ? `current member ${member.first_name} ${member.last_name}, ` : ""}${year ? `the ${year} result and margin, ` : ""}candidates for the next election, postcodes and a map.`,
    path: `/electorates/${encodeURIComponent(name)}`,
  });
}

export default async function ElectoratePage({ params }: { params: Promise<{ name: string }> }) {
  const name = decodeURIComponent((await params).name);
  if (!electorateExists(name)) {
    // Old or hand-typed links in another case or spelling ("/electorates/kooyong").
    const canonical = canonicalElectorateName(name);
    if (canonical) permanentRedirect(`/electorates/${encodeURIComponent(canonical)}`);
    notFound();
  }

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

  const { count: announcedCount, sittingUnconfirmed } = federalCandidacy(member?.id ?? null, announced);
  // Before the official list, a sitting member only counts as a candidate once a source says so.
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
      : announced.map((a) => ({
          key: a.name,
          name: a.name,
          party: a.party,
          person_id: a.person_id,
          sitting: a.person_id === member?.id,
          status: "Announced, not yet nominated",
          note: (
            <>
              Announced{a.announced ? ` ${formatDate(a.announced)}` : ""} · <a href={a.source_url} className="link">source</a>
            </>
          ),
        }));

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
                    {`${member.first_name} ${member.last_name}`}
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
              label: nominated.length > 0 ? "Candidates next election" : "Announced candidates, next election",
              value: String(nominated.length > 0 ? nominated.length : announcedCount),
              note: nominated.length > 0 ? "Official AEC list" : announcedCount === 0 ? "None with a source so far" : "With a source, before the official list",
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
              {candidates.length > 0 ? (
                <CandidateList items={candidates} />
              ) : (
                <p className="text-ink-2">No candidates have been announced for {name} yet.</p>
              )}
              {nominated.length === 0 && sittingUnconfirmed && member && (
                <div className="mt-5 border-t border-rule pt-4">
                  <h3 className="font-semibold">Sitting member</h3>
                  <p className="mt-1 text-sm text-ink-2">
                    <Link href={`/members/${member.id}`} className="link">{`${member.first_name} ${member.last_name}`}</Link>{" "}
                    ({partyName(member.party)}) holds the seat, but no source yet confirms they&apos;ll recontest it, so they aren&apos;t counted above.
                  </p>
                </div>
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
            <ReportCorrection record={`${name} federal electorate`} path={`/electorates/${encodeURIComponent(name)}`} />
          </>
        }
      />
    </div>
  );
}
