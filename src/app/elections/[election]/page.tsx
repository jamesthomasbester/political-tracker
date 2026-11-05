import { isOpenEndedSearch, pageMeta } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStateElection, latestContests, officialListStatus, stateCandidates, stateDistricts, stateMembers, statePostcodeDistricts } from "@/lib/state";
import { formatDate, party, residentShare, slugify, formatMargin } from "@/lib/format";
import { BarList, Callout, Card, PageHeader, SegmentedLinks, StatStrip, WithAside } from "@/components/ui";
import { KeyDates } from "@/components/StateElection";
import { partyColor } from "@/components/viz";
import { marginLabel } from "@/components/ElectionResult";

export const dynamic = "force-dynamic";

type Search = { region?: string; sort?: string; postcode?: string };

export async function generateMetadata({ params, searchParams }: { params: Promise<{ election: string }>; searchParams: Promise<Search> }) {
  const election = getStateElection((await params).election);
  if (!election) return {};
  const { postcode } = await searchParams;
  return pageMeta({
    title: `${election.name}: candidates in every district`,
    description: `A guide to the ${election.name}: candidates, sitting members, previous results and a map for each of the ${stateDistricts(election.jurisdiction).length} districts.`,
    path: `/elections/${election.id}`,
    noindex: isOpenEndedSearch(postcode),
  });
}

export default async function StateElectionPage({ params, searchParams }: { params: Promise<{ election: string }>; searchParams: Promise<Search> }) {
  const { election: id } = await params;
  const sp = await searchParams;
  const election = getStateElection(id);
  if (!election) notFound();
  const j = election.jurisdiction;
  const base = `/elections/${election.id}`;

  const districts = stateDistricts(j);
  const contests = latestContests(j);
  const members = stateMembers(j);
  const candidates = stateCandidates(election.id);
  const official = officialListStatus(candidates, districts.length);
  const today = new Date().toISOString().slice(0, 10);

  const regions = [...new Set(districts.map((d) => d.region).filter(Boolean))].sort() as string[];
  const region = regions.includes(sp.region ?? "") ? sp.region! : "";
  const sort = sp.sort === "name" ? "name" : "margin";
  const postcode = /^\d{4}$/.test(sp.postcode?.trim() ?? "") ? sp.postcode!.trim() : null;
  const postcodeMatches = postcode ? statePostcodeDistricts(j, postcode) : [];

  const countBy = new Map<string, number>();
  for (const c of candidates) countBy.set(c.district, (countBy.get(c.district) ?? 0) + 1);

  const rows = districts
    .filter((d) => !region || d.region === region)
    .map((d) => {
      const tcp = contests.get(d.district)?.two_candidate_preferred ?? [];
      return { ...d, tcp, margin: tcp.length === 2 ? tcp[0].pct - 50 : 99, member: members.get(d.district) };
    })
    .sort((a, b) => (sort === "name" ? a.district.localeCompare(b.district) : a.margin - b.margin));

  const marginal = [...contests.values()].filter((c) => c.two_candidate_preferred[0].pct - 50 < 6).length;
  const changedSince = [...contests.values()].filter((c) => c.contest !== "2022 state election").length;

  // Districts contested by each party. Count districts, not people: several independents can run in one district.
  const byParty = new Map<string, Set<string>>();
  for (const c of candidates) {
    const p = party(c.party).short;
    byParty.set(p, (byParty.get(p) ?? new Set()).add(c.district));
  }
  const partyRows = [...byParty.entries()].map(([p, d]) => [p, d.size] as const).sort((a, b) => b[1] - a[1]);
  const href = (q: Partial<Search>) => {
    const next = new URLSearchParams(Object.entries({ region, sort: sort === "name" ? "name" : "", ...q }).filter(([, v]) => v) as [string, string][]);
    return `${base}${next.size ? `?${next}` : ""}`;
  };

  return (
    <div className="space-y-8">
      <PageHeader
        size="display"
        crumbs={[{ label: "Elections", href: "/elections" }, { label: election.name }]}
        kicker={`Victorian state election · ${election.house}`}
        title={election.name}
        lede={`${new Date(election.date + "T00:00:00").toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}. All ${districts.length} Legislative Assembly districts: who is running, and how close each seat was last time.`}
      />

      <Card boxed title="Find your district">
        <form action={base} className="flex flex-wrap gap-2">
          <input
            name="postcode"
            defaultValue={postcode ?? ""}
            inputMode="numeric"
            placeholder="Victorian postcode, e.g. 3040"
            className="min-w-0 flex-1 basis-48 rounded-md border border-line bg-page px-3 py-2"
          />
          <button className="rounded-md bg-accent px-4 py-2 font-medium text-surface">Find</button>
        </form>
        {postcode && (
          <div className="mt-4 text-sm">
            {postcodeMatches.length === 0 ? (
              <p className="text-ink-2">Postcode {postcode} isn&apos;t a Victorian residential postcode.</p>
            ) : (
              <>
                <p className="text-ink-2">
                  {postcodeMatches.length === 1
                    ? `Postcode ${postcode} is in:`
                    : `Postcode ${postcode} is split across ${postcodeMatches.length} districts. Which one you're in depends on your street address:`}
                </p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {postcodeMatches.map((m) => (
                    <li key={m.district}>
                      <Link href={`${base}/${slugify(m.district)}`} className="inline-block rounded-md border border-accent bg-accent-soft px-3 py-1.5 font-medium">
                        {m.district}
                        {" "}→
                      </Link>
                    </li>
                  ))}
                </ul>
                {postcodeMatches.length > 1 && (
                  <p className="mt-3 text-ink-2">
                    {postcodeMatches.map((m) => `${residentShare(m.share)} of the postcode's residents live in ${m.district}`).join("; ")}{" "}
                    (2021 Census). To confirm your district,{" "}
                    <a className="link" href="https://www.vec.vic.gov.au/enrolment/check-my-enrolment">check your enrolment with the VEC</a>.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </Card>

      <KeyDates dates={election.info.key_dates} today={today} />

      <StatStrip
        items={[
          official === "complete"
            ? { label: "Candidates nominated", value: String(candidates.length), note: `In all ${districts.length} districts · VEC official list` }
            : {
                label: "Candidates announced",
                value: String(candidates.length),
                note: `Across ${countBy.size} districts · ${official === "partial" ? "official list loading" : "official list after 9 Nov"}`,
              },
          { label: "Marginal seats", value: String(marginal), note: "Won by under 6 points at the last contest" },
          { label: "Changed since 2022", value: String(changedSince), note: "By-elections or a supplementary election" },
        ]}
      />

      <WithAside
        main={
          <>
            <Card
              title="Every district"
              subtitle="Margin at the last contest after preferences. Bar colour shows the party that won it."
            >
              <SegmentedLinks
                active={sort}
                options={[
                  { key: "margin", label: "Closest first", href: href({ sort: "" }) },
                  { key: "name", label: "A–Z", href: href({ sort: "name" }) },
                ]}
              />
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <Link href={href({ region: "" })} className={`rounded-full border px-3 py-1 ${!region ? "border-accent bg-accent-soft" : "border-line"}`}>
                  All regions
                </Link>
                {regions.map((r) => (
                  <Link key={r} href={href({ region: r })} scroll={false} className={`rounded-full border px-3 py-1 ${r === region ? "border-accent bg-accent-soft" : "border-line hover:border-ink-2"}`}>
                    {r}
                  </Link>
                ))}
              </div>
              <div className="mt-6">
                <BarList
                  max={Math.max(...rows.map((r) => (r.margin === 99 ? 0 : r.margin)), 1)}
                  items={rows.map((r) => ({
                    key: r.district,
                    label: r.district,
                    href: `${base}/${slugify(r.district)}`,
                    value: r.margin === 99 ? 0 : r.margin,
                    display: r.margin === 99 ? "—" : formatMargin(r.margin),
                    color: r.tcp[0] ? partyColor(r.tcp[0].party) : undefined,
                    sub: r.member?.name
                      ? `${r.member.name} (${party(r.member.party!).short})`
                      : `Vacant since ${formatDate(r.member?.as_of ?? "")}`,
                    subRight: `${countBy.get(r.district) ?? 0} candidates · ${r.margin === 99 ? "" : marginLabel(r.margin)}`,
                    tip: r.tcp.length === 2 ? `${r.district}: ${party(r.tcp[0].party).short} ${r.tcp[0].pct}% v ${party(r.tcp[1].party).short} ${r.tcp[1].pct}%` : undefined,
                  }))}
                />
              </div>
            </Card>
          </>
        }
        aside={
          <>
            <Card
              title={<span className="text-lg">Who&apos;s running</span>}
              subtitle={official === "complete" ? "Districts each party is contesting, from the VEC's official list." : "Districts each party has announced a candidate in so far."}
            >
              <BarList
                max={districts.length}
                items={partyRows.slice(0, 10).map(([p, n]) => ({
                  key: p,
                  label: p,
                  value: n,
                  display: `${n} of ${districts.length}`,
                  color: partyColor(p),
                }))}
              />
            </Card>
            <Callout>
              {official === "complete" ? (
                <>
                  Candidates are from the VEC&apos;s{" "}
                  <a className="link" href={election.info.official_candidates_source}>official list</a>, in ballot paper order on each
                  district&apos;s page.
                </>
              ) : (
                <>
                  Candidates are those publicly announced or preselected, tracked by the{" "}
                  <a className="link" href="https://www.tallyroom.com.au/vic2026">Tally Room</a>.{" "}
                  {official === "partial"
                    ? "Districts are switching to the VEC's official list as it's loaded."
                    : "The VEC's official list replaces this after nominations close at 12 noon on 9 November."}
                </>
              )}{" "}
              Results are from the{" "}
              <a className="link" href="https://www.vec.vic.gov.au/results/state-election-results/2022-state-election-results">VEC</a>.
            </Callout>
          </>
        }
      />
    </div>
  );
}
