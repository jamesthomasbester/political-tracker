import { TrackOpen } from "@/components/Telemetry";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { districtContests, getStateElection, listStateElections, resultsStatus, stateCandidates, stateDistrictPostcodes, stateDistricts, stateHtvCards, stateHtvPreferences, stateMemberContact, stateMembers, stateResults } from "@/lib/state";
import { matchCards } from "@/lib/htv-cards";
import { HtvPreferences } from "@/components/HtvPreferences";
import { telHref } from "@/lib/state-contacts";
import { displayName, formatDate, formatMargin, nameKey, party, partyName, slugify } from "@/lib/format";
import { Kicker, PageHeader, ReportCorrection, RowList, WithAside } from "@/components/ui";
import { pageMeta } from "@/lib/seo";
import { CandidateCard, DistrictResult, ResultTable, TcpBar, VotingHelp } from "@/components/StateElection";
import { incumbentStatus } from "@/lib/candidacy";
import { marginLabel } from "@/components/ElectionResult";
import { ElectorateMap } from "@/components/ElectorateMap";

/** Every district of every state election is prerendered at each nightly build. */
export function generateStaticParams() {
  return listStateElections().flatMap((e) => stateDistricts(e.jurisdiction).map((d) => ({ election: e.id, district: slugify(d.district) })));
}

/** Sort key: surname (last word), then given names. */
const surnameKey = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return `${parts[parts.length - 1]} ${parts.slice(0, -1).join(" ")}`.toLowerCase();
};

export async function generateMetadata({ params }: { params: Promise<{ election: string; district: string }> }) {
  const { election: electionId, district: slug } = await params;
  const election = getStateElection(electionId);
  const district = election && stateDistricts(election.jurisdiction).find((d) => slugify(d.district) === slug);
  if (!election || !district) return {};
  const name = district.district;
  const lastYear = districtContests(election.jurisdiction, name)[0]?.date.slice(0, 4);
  const compare = lastYear ? ` and compare the ${lastYear} result` : "";
  const upcoming = election.date >= new Date().toISOString().slice(0, 10);
  const counting = resultsStatus(election) !== "upcoming";
  return pageMeta({
    title: counting ? `${name} results and candidates | ${election.name}` : `${name} district candidates | ${election.name}`,
    description: counting
      ? `Results for ${name} at the ${election.name}: first preferences, the count after preferences and the swing since ${lastYear ?? "the last election"}.`
      : upcoming
        ? `See who is running in ${name} at the ${election.name}, check nomination status${compare}.`
        : `The candidates in ${name} at the ${election.name}${lastYear ? `, with the ${lastYear} result for comparison` : ""}.`,
    path: `/elections/${election.id}/${slugify(name)}`,
  });
}

export default async function DistrictPage({ params }: { params: Promise<{ election: string; district: string }> }) {
  const { election: electionId, district: slug } = await params;
  const election = getStateElection(electionId);
  if (!election) notFound();
  const j = election.jurisdiction;
  const district = stateDistricts(j).find((d) => slugify(d.district) === slug);
  if (!district) {
    // Hand-typed links in another case or with spaces ("/elections/vic-2026/Melbourne").
    const alias = stateDistricts(j).find((d) => slugify(d.district) === slugify(decodeURIComponent(slug)));
    if (alias) permanentRedirect(`/elections/${election.id}/${slugify(alias.district)}`);
    notFound();
  }

  const name = district.district;
  const [last, ...earlier] = districtContests(j, name);
  const member = stateMembers(j).get(name);
  const contact = member?.name ? stateMemberContact(j, name) : null;
  const listed = stateCandidates(election.id, name);
  const official = listed.some((c) => c.status === "nominated");
  // Ballot paper order once the VEC has drawn it; until then by surname, so no order is implied.
  const candidates = official
    ? listed.sort((a, b) => (a.ballot_position ?? Infinity) - (b.ballot_position ?? Infinity))
    : listed.sort((a, b) => surnameKey(a.name).localeCompare(surnameKey(b.name)));
  const postcodes = stateDistrictPostcodes(j, name);
  const tcp = last?.two_candidate_preferred ?? [];
  const margin = tcp.length === 2 ? tcp[0].pct - 50 : null;
  const base = `/elections/${election.id}`;
  const electionDay = new Date(election.date + "T00:00:00").toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const upcoming = election.date >= new Date().toISOString().slice(0, 10);
  const status = resultsStatus(election);
  const result = status === "upcoming" ? undefined : stateResults(election.id).get(name);

  // Flags: the sitting member, or a person who ran here last time (matched by name, never by party).
  const lastNames = new Map((last?.first_preferences ?? []).map((r) => [nameKey(r.name), r]));
  const earlierNames = new Set(earlier.flatMap((c) => c.first_preferences.map((r) => nameKey(r.name))));
  const sitting = member?.name ? nameKey(member.name) : null;
  const incumbent = incumbentStatus(member?.name ?? null, candidates);
  const isByElection = last && last.contest !== "2022 state election";
  const withProfile = candidates.filter((c) => c.bio).length;
  const listedBy = candidates[0]?.listed_by;
  const htvCards = stateHtvCards(election.id, name);
  const htvPreferences = stateHtvPreferences(election.id, name);

  return (
    <div className="space-y-10">
      <TrackOpen type="district" label={name} />
      <PageHeader
        size="display"
        crumbs={[{ label: "Elections", href: "/elections" }, { label: election.name, href: base }, { label: name }]}
        kicker={`Victorian state election · ${election.house}`}
        title={name}
        lede={
          <>
            A Legislative Assembly district{district.region ? ` in the ${district.region} region` : ""}. Election day {upcoming ? "is" : "was"} {electionDay}.
          </>
        }
        meta={
          <div className="pt-2">
            <Kicker>Current member</Kicker>
            <p className="mt-0.5 text-ink">
              {member?.name ? (
                <>
                  {member.name}, {partyName(member.party!)}
                  {member.note && <span className="text-ink-2"> ({member.note})</span>}
                  {incumbent.status === "not-announced" && (
                    <span className="block text-ink-2">
                      Not among the candidates announced so far for {election.date.slice(0, 4)}. The list may be incomplete; this
                      doesn&apos;t mean they&apos;re retiring.
                    </span>
                  )}
                  {incumbent.status === "not-nominated" && (
                    <span className="block text-ink-2">Not on the official list of nominated candidates for {election.date.slice(0, 4)}.</span>
                  )}
                </>
              ) : (
                <>Vacant. {member?.note}</>
              )}
            </p>
          </div>
        }
      />

      <WithAside
        main={
          <>
            {status !== "upcoming" && <DistrictResult district={name} status={status} result={result} previous={last} />}
            <section aria-labelledby="candidates">
              <div className="border-t border-ink/80 pt-5">
                <Kicker>Candidates</Kicker>
                <h2 id="candidates" className="serif mt-1 text-3xl font-semibold sm:text-4xl">
                  {upcoming ? "Who's running" : "Who ran"}
                </h2>
                <p className="mt-2 max-w-3xl text-ink-2">
                  {candidates.length === 0
                    ? "No candidates have been announced yet."
                    : official
                      ? `${candidates.length} candidates ${upcoming ? "on" : "were on"} the VEC's official list for ${name}, in ballot paper order.`
                      : `${candidates.length} candidates have been announced or preselected for ${name}, listed by surname. The VEC draws ballot order and publishes the official list after nominations close at 12 noon on 9 November.`}
                </p>
                {listedBy && (
                  <p className="mt-2 max-w-3xl text-sm text-ink-2">
                    Candidate list: <a className="link" href={listedBy.url}>{listedBy.label}</a>
                    {listedBy.accessed && `, checked ${formatDate(listedBy.accessed)}`}.{" "}
                    {withProfile === candidates.length
                      ? "Each candidate has a profile, written by this site from the sources listed with it."
                      : withProfile === 0
                        ? "We haven't written profiles for this district yet; we add them only from sources we can list."
                        : `${withProfile} of ${candidates.length} candidates have a profile so far, written by this site from the sources listed with it.`}
                  </p>
                )}
              </div>
              <div className="mt-2 divide-y divide-rule">
                {candidates.map((c) => {
                  const k = nameKey(c.name);
                  const prior = lastNames.get(k);
                  const ranBefore = prior
                    ? `Ran here in ${last!.date.slice(0, 4)}: ${prior.pct.toFixed(1)}%`
                    : earlierNames.has(k)
                      ? "Has run here before"
                      : null;
                  return <CandidateCard key={c.name} c={c} sitting={k === sitting} ranBefore={k === sitting ? null : ranBefore} />;
                })}
              </div>
            </section>
            {upcoming && election.info.voting && (
              <VotingHelp
                district={name}
                region={district.region}
                keyDates={election.info.key_dates}
                voting={election.info.voting}
                htv={htvCards.fetched_at ? { ...matchCards(candidates, htvCards.cards), fetched_at: htvCards.fetched_at } : undefined}
              />
            )}
            <HtvPreferences district={name} prefs={htvPreferences} cards={htvCards.cards} candidates={candidates} />
            {contact && (
              <section aria-labelledby="contact" className="border-t border-ink/80 pt-5">
                <Kicker>Your state member</Kicker>
                <h2 id="contact" className="serif mt-1 mb-4 text-2xl font-semibold sm:text-3xl">Contact {member!.name}</h2>
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)]">
                  <dt className="font-semibold">Electorate office</dt>
                  <dd className="text-ink-2">{contact.address}</dd>
                  {contact.postal && (
                    <>
                      <dt className="font-semibold">Postal address</dt>
                      <dd className="text-ink-2">{contact.postal}</dd>
                    </>
                  )}
                  <dt className="font-semibold">Phone</dt>
                  <dd><a className="link" href={telHref(contact.phone)}>{contact.phone}</a></dd>
                  <dt className="font-semibold">Email</dt>
                  <dd className="min-w-0 break-words"><a className="link" href={`mailto:${contact.email}`}>{contact.email}</a></dd>
                  {contact.links.length > 0 && (
                    <>
                      <dt className="font-semibold">Online</dt>
                      <dd className="flex flex-wrap gap-x-4 gap-y-1">
                        {contact.links.map((l) => (
                          <a key={l.url} className="link" href={l.url} rel="nofollow noopener">
                            {l.label}<span aria-hidden> ↗</span>
                          </a>
                        ))}
                      </dd>
                    </>
                  )}
                </dl>
                <p className="mt-4 text-sm text-ink-2">
                  Source:{" "}
                  <a className="link" href="https://www.parliament.vic.gov.au/contacting-members/download-member-contacts/">Parliament of Victoria</a>
                  {contact.updated && `, updated ${formatDate(contact.updated)}`}.
                </p>
              </section>
            )}
            <section aria-labelledby="map" className="border-t border-ink/80 pt-5">
              <h2 id="map" className="serif mb-4 text-2xl font-semibold sm:text-3xl">Where {name} is</h2>
              <ElectorateMap
                src={`/boundaries/${j}/${slug}.json`}
                name={name}
                boundary="District boundary from the 2021 redivision, via the ABS."
              />
            </section>
          </>
        }
        aside={
          <>
            {last && (
              <section aria-labelledby="previous" className="space-y-5">
                <div>
                  <Kicker>Previous election</Kicker>
                  <h2 id="previous" className="serif mt-1 text-2xl font-semibold sm:text-3xl">
                    {isByElection ? last.contest : `${last.date.slice(0, 4)} result`}
                  </h2>
                  {isByElection && <p className="mt-1 text-sm text-ink-2">This replaced the 2022 result for {name}.</p>}
                </div>

                {margin !== null && (
                  <div className="grid grid-cols-[auto_1fr] items-center gap-4 rounded-md bg-surface-2 p-4">
                    <div>
                      <Kicker>Margin</Kicker>
                      <p className="serif text-4xl font-semibold tabular">{formatMargin(margin)}</p>
                    </div>
                    <p className="border-l border-rule pl-4 text-sm text-ink-2">
                      {party(tcp[0].party).short} won by this much after preferences in {last.date.slice(0, 4)}. By the AEC&apos;s
                      thresholds that result was {marginLabel(margin)}. It describes the last result, not a forecast.
                    </p>
                  </div>
                )}

                <div>
                  <h3 className="mb-2 font-semibold">First preferences</h3>
                  <ResultTable rows={last.first_preferences} caption={`${last.contest}, first preferences`} />
                </div>

                {tcp.length === 2 && (
                  <div>
                    <h3 className="mb-2 font-semibold">After preferences (two-candidate preferred)</h3>
                    <TcpBar rows={tcp} />
                    {last.tcp_source && last.tcp_source !== last.source_url && (
                      <p className="mt-2 text-xs text-ink-2">
                        The winner passed 50% before every preference was counted; these final-two figures are from the VEC&apos;s{" "}
                        <a className="link" href={last.tcp_source}>indicative full distribution</a>.
                      </p>
                    )}
                  </div>
                )}

                <p className="text-xs text-ink-2">
                  Results: <a className="link" href={last.source_url}>Victorian Electoral Commission</a>.
                </p>
              </section>
            )}

            {earlier.length > 0 && (
              <section aria-labelledby="earlier" className="border-t border-rule pt-5">
                <h2 id="earlier" className="font-semibold">Earlier result</h2>
                <RowList>
                  {earlier.map((c) => (
                    <li key={c.contest} className="py-2 text-sm text-ink-2">
                      {c.contest}: {displayName(c.two_candidate_preferred[0].name)} ({party(c.two_candidate_preferred[0].party).short}){" "}
                      {c.two_candidate_preferred[0].pct.toFixed(1)}% after preferences
                    </li>
                  ))}
                </RowList>
              </section>
            )}

            {postcodes.length > 0 && (
              <section aria-labelledby="postcodes" className="border-t border-rule pt-5">
                <h2 id="postcodes" className="font-semibold">Postcodes in {name}</h2>
                <ul className="mt-3 flex flex-wrap gap-2 text-sm tabular">
                  {postcodes.map((p) => (
                    <li key={p.postcode} className="rounded-sm bg-surface-2 px-2 py-0.5">
                      {p.postcode}
                      {p.share < 0.95 && <span className="text-ink-2"> (part)</span>}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-ink-2">
                  &ldquo;Part&rdquo; means the postcode is shared with another district.{" "}
                  <a className="link" href="https://www.vec.vic.gov.au/enrolment/check-my-enrolment">Check your enrolment</a> to confirm yours.
                </p>
              </section>
            )}

            <Link href={base} className="link block text-sm">
              ← All districts in the {election.name}
            </Link>
            <ReportCorrection record={`${name}, ${election.name}`} path={`${base}/${slug}`} />
          </>
        }
      />
    </div>
  );
}
