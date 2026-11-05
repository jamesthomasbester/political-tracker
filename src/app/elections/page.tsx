import { pageMeta } from "@/lib/seo";
import Link from "next/link";
import { getAnnouncedCandidates, latestElection, seatMargins } from "@/lib/queries";
import { formatDate, party, formatMargin } from "@/lib/format";
import { DataTable, PartyBadge, partyColor } from "@/components/viz";
import { marginLabel } from "@/components/ElectionResult";
import { BarList, Card, Kicker, PageHeader, StatStrip } from "@/components/ui";
import { listStateElections, officialListStatus, resultsStatus, stateCandidates, stateDistricts } from "@/lib/state";

export const dynamic = "force-dynamic";

const SHOWN = 15;

export const metadata = pageMeta({
  title: "Australian elections: candidates and results",
  description: "The 2026 Victorian state election guide and federal electorates: candidates, past results and the margin in every seat.",
  path: "/elections",
});

export default function ElectionsPage() {
  const past = latestElection("final");
  const upcoming = latestElection("upcoming");
  const announced = getAnnouncedCandidates();
  const seats = past ? seatMargins(past.id) : [];
  const margin = (s: (typeof seats)[number]) => s.winner_tcp - 50;
  const counts = {
    marginal: seats.filter((s) => margin(s) < 6).length,
    fairly: seats.filter((s) => margin(s) >= 6 && margin(s) < 10).length,
    safe: seats.filter((s) => margin(s) >= 10).length,
  };

  return (
    <div className="space-y-10">
      <PageHeader
        crumbs={[{ label: "Elections" }]}
        title="Elections"
        lede="Upcoming elections, who is running, and how close each seat was last time. Federal and state elections are covered separately."
      />

      <form action="/" className="card flex flex-wrap items-end gap-3 p-5">
        <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <span className="font-semibold">Find your electorate</span>
          <span className="text-sm text-ink-2">Enter a postcode to see your federal electorate and, in Victoria, your state district.</span>
          <input name="q" inputMode="numeric" placeholder="Postcode, e.g. 3040" className="field mt-1" />
        </label>
        <button className="btn-primary">Find</button>
      </form>

      <section aria-labelledby="state" className="space-y-4">
        <div className="border-t border-ink/80 pt-5">
          <Kicker>State</Kicker>
          <h2 id="state" className="serif mt-1 text-3xl font-semibold">State elections</h2>
        </div>
        {listStateElections()
          // Upcoming, or past election day while the count is on (and after, with its results).
          .filter((e) => e.date >= new Date().toISOString().slice(0, 10) || resultsStatus(e) !== "upcoming")
          .map((e) => {
            const candidates = stateCandidates(e.id);
            const official = officialListStatus(candidates, stateDistricts(e.jurisdiction).length) === "complete";
            return (
              <Link key={e.id} href={`/elections/${e.id}`} className="group block rounded-md bg-surface-2 p-5 hover:bg-accent-soft">
                <Kicker>
                  {{ upcoming: "Upcoming", counting: "Counting", final: "Results" }[resultsStatus(e)]} ·{" "}
                  {new Date(e.date + "T00:00:00").toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                </Kicker>
                <p className="serif mt-1 text-2xl font-semibold group-hover:underline">{e.name} →</p>
                <p className="mt-1 text-ink-2">
                  {resultsStatus(e) === "upcoming"
                    ? `${e.house}: ${candidates.length} ${official ? "candidates on the VEC's official list" : "candidates listed so far"}, with previous results for every district and profiles as they're written.`
                    : `${e.house}: ${resultsStatus(e) === "final" ? "results" : "the count so far"} in every district, with the swing since the last election.`}
                </p>
              </Link>
            );
          })}
      </section>

      <section aria-labelledby="federal" className="space-y-6">
        <div className="border-t border-ink/80 pt-5">
          <Kicker>Federal · House of Representatives</Kicker>
          <h2 id="federal" className="serif mt-1 text-3xl font-semibold">Federal elections</h2>
        </div>
      <section>
        <h3 className="text-xl font-semibold">{upcoming ? upcoming.name : "Next federal election"}</h3>
        {upcoming ? (
          <p className="mt-1 text-sm text-ink-2">
            Nominations have closed and the AEC has published the official candidate list. Open any electorate below to
            see who is running there.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-2">
              The next federal election must be held by 2028. The AEC publishes the official candidate list once
              nominations close, a few weeks before polling day. Until then, this list covers candidates who have been
              publicly announced or preselected, each with a source.
            </p>
            {announced.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr className="border-b border-line">
                      <th className="py-2 pr-4 font-normal">Electorate</th>
                      <th className="py-2 pr-4 font-normal">Candidate</th>
                      <th className="py-2 pr-4 font-normal">Party</th>
                      <th className="py-2 font-normal">Announced</th>
                    </tr>
                  </thead>
                  <tbody>
                    {announced.map((a) => (
                      <tr key={`${a.electorate}-${a.name}`} className="border-b border-line">
                        <td className="py-2 pr-4">
                          <Link href={`/electorates/${encodeURIComponent(a.electorate)}`} className="hover:underline">
                            {a.electorate}
                          </Link>
                        </td>
                        <td className="py-2 pr-4">{a.name}</td>
                        <td className="py-2 pr-4"><PartyBadge name={a.party} /></td>
                        <td className="py-2 whitespace-nowrap">
                          <a href={a.source_url} className="link">{a.announced ? formatDate(a.announced) : "source"}</a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">No announced candidates have been recorded yet.</p>
            )}
          </>
        )}
      </section>

      {past && seats.length > 0 && (
        <>
          <StatStrip
            items={[
              { label: "Marginal seats", value: String(counts.marginal), note: "Won by under 6 points after preferences" },
              { label: "Fairly safe seats", value: String(counts.fairly), note: "Won by 6 to 10 points" },
              { label: "Safe seats", value: String(counts.safe), note: "Won by more than 10 points" },
            ]}
          />

          <Card
            title={`Closest seats at the ${past.name}`}
            subtitle="Margin is how far the winner finished above 50% after preferences at the 2025 election. Bar colour shows the winning party. Marginal and safe use the AEC's thresholds and describe that result, not a forecast."
          >
            <BarList
              items={seats.slice(0, SHOWN).map((s) => ({
                key: s.electorate,
                label: (
                  <>
                    {s.electorate} <span className="font-normal text-ink-2">{s.state}</span>
                  </>
                ),
                href: `/electorates/${encodeURIComponent(s.electorate)}`,
                value: margin(s),
                display: formatMargin(margin(s)),
                color: partyColor(s.winner_party),
                sub: `${s.winner} (${party(s.winner_party).short}) over ${s.runner_up} (${party(s.runner_up_party).short})`,
                subRight: s.changed_hands ? "Changed hands" : undefined,
                tip: `${s.electorate}: ${s.winner_tcp.toFixed(1)}% after preferences`,
              }))}
            />
            <DataTable summary={`All ${seats.length} seats by margin`}>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="py-1 pr-4 font-normal">Electorate</th>
                    <th className="py-1 pr-4 font-normal">Winner</th>
                    <th className="py-1 pr-4 font-normal">Runner-up</th>
                    <th className="py-1 pr-4 text-right font-normal">Margin</th>
                    <th className="py-1 font-normal">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {seats.map((s) => (
                    <tr key={s.electorate} className="border-b border-line">
                      <td className="py-1 pr-4">
                        <Link href={`/electorates/${encodeURIComponent(s.electorate)}`} className="hover:underline">
                          {s.electorate}
                        </Link>{" "}
                        <span className="text-muted">{s.state}</span>
                      </td>
                      <td className="py-1 pr-4">{s.winner} <span className="text-muted">({party(s.winner_party).short})</span></td>
                      <td className="py-1 pr-4">{s.runner_up} <span className="text-muted">({party(s.runner_up_party).short})</span></td>
                      <td className="py-1 pr-4 text-right tabular">{margin(s).toFixed(1)}</td>
                      <td className="py-1 text-ink-2">{marginLabel(margin(s))}{s.changed_hands ? ", changed hands" : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTable>
          </Card>
        </>
      )}
      </section>
    </div>
  );
}
