import Link from "next/link";
import { notFound } from "next/navigation";
import {
  districtContests,
  getStateElection,
  stateCandidates,
  stateDistrictPostcodes,
  stateDistricts,
  stateMembers,
} from "@/lib/state";
import { displayName, formatDate, nameKey, party, partyName, slugify } from "@/lib/format";
import { Callout, Card, Eyebrow, RowList, StatStrip, WithAside } from "@/components/ui";
import { CandidateCard, ResultTable, TcpBar } from "@/components/StateElection";
import { marginLabel } from "@/components/ElectionResult";

export const dynamic = "force-dynamic";

export default async function DistrictPage({ params }: { params: Promise<{ election: string; district: string }> }) {
  const { election: electionId, district: slug } = await params;
  const election = getStateElection(electionId);
  if (!election) notFound();
  const j = election.jurisdiction;
  const district = stateDistricts(j).find((d) => slugify(d.district) === slug);
  if (!district) notFound();

  const name = district.district;
  const [last, ...earlier] = districtContests(j, name);
  const member = stateMembers(j).get(name);
  const candidates = stateCandidates(election.id, name);
  const postcodes = stateDistrictPostcodes(j, name);
  const tcp = last?.two_candidate_preferred ?? [];
  const margin = tcp.length === 2 ? tcp[0].pct - 50 : null;
  const base = `/elections/${election.id}`;

  // Flag candidates who are the sitting member, or ran here last time.
  const lastNames = new Map((last?.first_preferences ?? []).map((r) => [nameKey(r.name), r]));
  const earlierNames = new Set(earlier.flatMap((c) => c.first_preferences.map((r) => nameKey(r.name))));
  const sitting = member?.name ? nameKey(member.name) : null;
  const recontesting = sitting !== null && candidates.some((c) => nameKey(c.name) === sitting);

  return (
    <div className="space-y-8">
      <header>
        <Eyebrow parts={[{ label: election.name, href: base }, { label: district.region ?? "Districts" }]} />
        <h1 className="mt-3 text-4xl font-semibold">{name}</h1>
        <p className="mt-2 text-lg text-ink-2">
          {member?.name ? (
            <>
              Held by {member.name} · {partyName(member.party!)}
              {member.note && <span className="text-base"> ({member.note})</span>}
              {!recontesting && candidates.length > 0 && (
                <span className="mt-1 block text-base">Not among the announced candidates for {election.date.slice(0, 4)}.</span>
              )}
            </>
          ) : (
            <>Vacant · {member?.note}</>
          )}
        </p>
      </header>

      <StatStrip
        items={[
          {
            label: `Margin at the ${last?.contest ?? "last election"}`,
            value: margin === null ? "—" : `${margin.toFixed(1)} pts`,
            note: margin === null ? undefined : `${party(tcp[0].party).short} over ${party(tcp[1].party).short} · a ${marginLabel(margin)} seat`,
          },
          {
            label: "Candidates announced",
            value: String(candidates.length),
            note: "The official list follows nominations closing on 9 November",
          },
          {
            label: "Election day",
            value: new Date(election.date + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" }),
            note: `${formatDate(election.date)} · ${election.house}`,
          },
        ]}
      />

      <WithAside
        main={
          <>
            {last && (
              <Card
                title={`${last.contest} result`}
                subtitle={
                  last.contest.includes("by-election") || last.contest.includes("supplementary")
                    ? `This replaced the 2022 result for ${name}.`
                    : "First preference votes"
                }
              >
                <ResultTable rows={last.first_preferences} />
                {tcp.length === 2 && (
                  <div className="mt-8">
                    <h3 className="mb-3 text-xs font-semibold tracking-wider uppercase">Two-candidate preferred</h3>
                    <TcpBar rows={tcp} />
                    {last.tcp_source && last.tcp_source !== last.source_url && (
                      <p className="mt-3 text-xs text-muted">
                        The winner passed 50% before every preference was counted. These final-two figures come from the
                        VEC&apos;s{" "}
                        <a className="link" href={last.tcp_source}>indicative full distribution of preferences</a>.
                      </p>
                    )}
                  </div>
                )}
                <p className="mt-4 text-xs text-muted">
                  Source: <a className="link" href={last.source_url}>Victorian Electoral Commission</a>
                </p>
              </Card>
            )}

            <Card
              title="2026 candidates"
              subtitle={`${candidates.length} announced so far, in alphabetical order. Ballot order is drawn after nominations close.`}
            >
              {candidates.length === 0 ? (
                <p className="text-sm text-ink-2">No candidates announced yet.</p>
              ) : (
                <div className="-mt-5">
                  {candidates.map((c) => {
                    const k = nameKey(c.name);
                    const prior = lastNames.get(k);
                    const ranBefore = prior
                      ? `Ran here in ${last!.contest.slice(0, 4)} · ${prior.pct.toFixed(1)}%`
                      : earlierNames.has(k)
                        ? "Ran here before"
                        : null;
                    return <CandidateCard key={c.name} c={c} sitting={k === sitting} ranBefore={k === sitting ? null : ranBefore} />;
                  })}
                </div>
              )}
              <p className="mt-4 text-xs text-muted">
                Candidate list:{" "}
                {candidates[0] && (
                  <>
                    <a className="link" href={candidates[0].listed_by.url}>{candidates[0].listed_by.label}</a>
                    {candidates[0].listed_by.accessed && `, checked ${formatDate(candidates[0].listed_by.accessed)}`}.{" "}
                  </>
                )}
                Profiles are written by this site from the linked sources.
              </p>
            </Card>
          </>
        }
        aside={
          <>
            <Card title={<span className="text-lg">About this race</span>}>
              <RowList>
                {member && (
                  <li className="py-3 first:pt-0 text-sm">
                    <div className="font-medium">{member.name ? "Sitting member" : "Vacant seat"}</div>
                    <div className="text-ink-2">
                      {member.name ? `${member.name} (${partyName(member.party!)})` : member.note}
                    </div>
                    <a className="text-xs link" href={member.source_url}>Parliament of Victoria</a>
                  </li>
                )}
                {earlier.length > 0 && (
                  <li className="py-3 text-sm">
                    <div className="font-medium">Earlier result</div>
                    <div className="text-ink-2">
                      {earlier.map((c) => (
                        <span key={c.contest} className="block">
                          {c.contest}: {displayName(c.two_candidate_preferred[0].name)} ({party(c.two_candidate_preferred[0].party).short}){" "}
                          {c.two_candidate_preferred[0].pct.toFixed(1)}%
                        </span>
                      ))}
                    </div>
                  </li>
                )}
                {district.region && (
                  <li className="py-3 text-sm">
                    <div className="font-medium">Upper house region</div>
                    <div className="text-ink-2">{district.region}</div>
                  </li>
                )}
              </RowList>
            </Card>

            {postcodes.length > 0 && (
              <Card title={<span className="text-lg">Postcodes in {name}</span>}>
                <ul className="flex flex-wrap gap-2 text-sm tabular">
                  {postcodes.map((p) => (
                    <li key={p.postcode} className="rounded-md border border-line px-2 py-0.5">
                      {p.postcode}
                      {p.share < 0.95 && <span className="text-muted"> part</span>}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-muted">&ldquo;Part&rdquo; means the postcode is shared with another district.</p>
              </Card>
            )}

            <Callout>
              Candidates here have been publicly announced or preselected. The VEC publishes the official list after
              nominations close at 12 noon on Monday 9 November.{" "}
              <a className="link" href={election.info.official_candidates_source}>VEC election page</a>
            </Callout>
            <Link href={base} className="block text-sm text-accent hover:underline">
              ← All districts
            </Link>
          </>
        }
      />
    </div>
  );
}
