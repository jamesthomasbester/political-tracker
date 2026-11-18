import { TrackOpen } from "@/components/Telemetry";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDivision, getDivisionPolicies, getDivisionVotes } from "@/lib/queries";
import { capitalise, divisionKind, formatDate, houseLabel, partyName, splitDivisionName } from "@/lib/format";
import { DataTable, PartyBadge, partyColor } from "@/components/viz";
import { Callout, Card, Chip, Eyebrow, ReportCorrection } from "@/components/ui";
import { Markdown } from "@/components/Markdown";
import { VoteLists } from "@/components/VoteLists";
import { divisionOutcome } from "@/lib/division-outcome";
import { clip, pageMeta } from "@/lib/seo";

/** Too many to prerender without making the build slow and the image large, so each renders on first visit and is then cached until the next build. */
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const division = getDivision(Number((await params).id));
  if (!division) return {};
  const { title } = splitDivisionName(division.name);
  const outcome = divisionOutcome(division);
  return pageMeta({
    title: `${title}: ${outcome.full}`,
    description: clip(`${outcome.full} in the ${houseLabel(division.house)} on ${formatDate(division.date)}. See how each member voted. Official title: ${division.name}`),
    path: `/divisions/${division.id}`,
  });
}

export default async function DivisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const division = getDivision(Number(id));
  if (!division) notFound();

  const votes = getDivisionVotes(division.id);
  const policies = getDivisionPolicies(division.id);
  const aye = votes.filter((v) => v.vote === "aye");
  const no = votes.filter((v) => v.vote === "no");
  const ayeCount = division.aye_votes ?? aye.length;
  const noCount = division.no_votes ?? no.length;
  const notRecorded = division.possible_turnout !== null ? Math.max(division.possible_turnout - ayeCount - noCount, 0) : null;
  const outcome = divisionOutcome(division);
  const { title, stage } = splitDivisionName(division.name);
  // The title doesn't always say it's an amendment vote; the question put in the chamber does.
  const kind = divisionKind(division.name) ?? (outcome.kind === "amendment" ? { label: "Amendment", detail: "A vote on changing the text of a bill or motion, not on passing it." } : null);
  const tvfyUrl = `https://theyvoteforyou.org.au/divisions/${division.house}/${division.date}/${division.number}`;

  // Parties in a fixed order (largest first) so the Aye and No bars line up; one shared scale.
  const parties = [...new Set(votes.map((v) => v.party))]
    .map((p) => ({ party: p, aye: aye.filter((v) => v.party === p).length, no: no.filter((v) => v.party === p).length }))
    .sort((a, b) => b.aye + b.no - (a.aye + a.no));
  const scale = Math.max(aye.length, no.length, 1);

  return (
    <div className="space-y-8">
      <TrackOpen type="bill" label={division.name} />
      <header className="space-y-3">
        <Eyebrow parts={[{ label: "Recent votes", href: `/divisions?house=${division.house}` }, { label: houseLabel(division.house) }]} />
        <p className="text-sm text-ink-2 tabular">
          {formatDate(division.date)}
          {division.clock_time ? ` · ${division.clock_time}` : ""}
          {division.number ? ` · Division ${division.number}` : ""}
        </p>
        <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">{title}</h1>
        <div className="flex flex-wrap gap-2">
          {stage && stage.length <= 60 && <Chip>{stage}</Chip>}
          {kind && <Chip>{kind.label}</Chip>}
        </div>
        {kind && <p className="text-sm text-ink-2">{kind.detail}</p>}
        <dl className="text-sm">
          <dt className="font-semibold">Official title</dt>
          <dd className="text-ink-2">
            {division.name}
            {division.name.length >= 250 && <span className="block text-xs">This title is cut short in the source data.</span>}
          </dd>
        </dl>
      </header>

      <section aria-labelledby="outcome" className="border-t border-ink/80 pt-5">
        <h2 id="outcome" className="serif text-2xl font-semibold sm:text-[1.75rem]">
          {outcome.label}
        </h2>
        {outcome.kind === "unclear" && ayeCount !== noCount && (
          <p className="mt-1 max-w-3xl text-sm text-ink-2">
            This says only which side won the vote, because what Aye and No meant here depends on the exact question put in the chamber.
          </p>
        )}
        <dl className="mt-4 grid grid-cols-3 gap-4 sm:max-w-lg">
          {[
            ["Aye", ayeCount],
            ["No", noCount],
            ["Not recorded voting", notRecorded],
          ].map(([label, n]) => (
            <div key={label as string}>
              <dt className="text-sm text-ink-2">{label}</dt>
              <dd className="serif text-4xl font-semibold tabular">{n === null ? "—" : String(n)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-ink-2">
          &ldquo;Not recorded voting&rdquo; is everyone eligible who isn&apos;t recorded as Aye or No, for example absent,
          paired, or presiding.
          {division.rebellions ? ` ${division.rebellions} voted differently from most of their party.` : ""}
        </p>
      </section>

      <Card title="What was decided">
        {division.summary && division.edited ? (
          <>
            <Markdown source={division.summary} />
            <p className="mt-4 text-xs text-muted">
              Summary written by They Vote For You contributors.{" "}
              <a className="link" href={tvfyUrl}>Read it with the debate</a>
            </p>
          </>
        ) : (
          <>
            <p>
              No plain-English summary has been written for this division yet.{" "}
              {outcome.kind === "unclear"
                ? "The official title above is the most reliable description of the question."
                : "The result above is read from the question recorded in the chamber, shown below."}
            </p>
            {division.summary?.trim() && (
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer text-ink-2 hover:text-ink">Text recorded with this division</summary>
                <div className="mt-3 border-l-2 border-axis pl-4 text-ink-2">
                  <Markdown source={division.summary} />
                </div>
                <p className="mt-2 text-xs text-muted">
                  This is the question as put in the chamber, with the name of the member who spoke before the vote. It
                  isn&apos;t a summary of the bill or motion.
                </p>
              </details>
            )}
            <p className="mt-4 text-sm">
              <a className="link" href={tvfyUrl}>See this division on They Vote For You</a>
            </p>
          </>
        )}
      </Card>

      {policies.length > 0 && (
        <Card title="Policies this vote counts towards" subtitle="How They Vote For You uses this vote when scoring members against each policy.">
          <ul className="divide-y divide-line">
            {policies.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
                <Link href={`/policies/${p.id}`} className="link">
                  {capitalise(p.name)}
                </Link>
                <span className="text-sm text-ink-2">
                  Supporters vote {p.vote.startsWith("aye") ? "Aye" : "No"}
                  {p.vote.endsWith("3") ? " · counts strongly" : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {votes.length > 0 && (
        <Card title="Votes by party" subtitle="Both bars use the same scale: number of members.">
          <div className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3">
            {[
              ["Aye", aye.length, "aye"],
              ["No", no.length, "no"],
            ].map(([label, total, key]) => (
              <div key={label as string} className="contents">
                <span className="text-sm font-semibold">{label as string}</span>
                <div className="flex items-center gap-2">
                  <div className="flex h-5 gap-[2px]" style={{ width: `${((total as number) / scale) * 100}%` }}>
                    {parties.map((p) => {
                      const n = p[key as "aye" | "no"];
                      if (!n) return null;
                      return (
                        <div
                          key={p.party}
                          tabIndex={0}
                          data-tip={`${label}: ${partyName(p.party)}\n${n} ${n === 1 ? "member" : "members"}`}
                          className="h-full first:rounded-l last:rounded-r"
                          style={{ flexGrow: n, background: partyColor(p.party) }}
                        />
                      );
                    })}
                  </div>
                  <span className="text-sm font-semibold tabular">{total as number}</span>
                </div>
              </div>
            ))}
          </div>
          <DataTable summary="Votes by party as a table">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="py-1.5 pr-4 font-normal">Party</th>
                  <th className="py-1.5 pr-4 text-right font-normal">Aye</th>
                  <th className="py-1.5 text-right font-normal">No</th>
                </tr>
              </thead>
              <tbody>
                {parties.map((p) => (
                  <tr key={p.party} className="border-b border-line">
                    <td className="py-1.5 pr-4"><PartyBadge name={p.party} full /></td>
                    <td className="py-1.5 pr-4 text-right">{p.aye}</td>
                    <td className="py-1.5 text-right">{p.no}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTable>
        </Card>
      )}

      <Card title="How each member voted">
        {votes.length > 0 ? (
          <VoteLists ayes={aye} noes={no} />
        ) : (
          <Callout>
            Individual votes for this division haven&apos;t been loaded. They&apos;re available on{" "}
            <a className="link" href={tvfyUrl}>They Vote For You</a>.
          </Callout>
        )}
      </Card>

      <ReportCorrection record={`Division ${division.id}: ${division.name}`} path={`/divisions/${division.id}`} />
    </div>
  );
}
