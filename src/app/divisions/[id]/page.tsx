import Link from "next/link";
import { notFound } from "next/navigation";
import { getDivision, getDivisionPolicies, getDivisionVotes } from "@/lib/queries";
import { capitalise, formatDate, houseLabel } from "@/lib/format";
import { PartyBadge, StackedBar, partyColor } from "@/components/viz";

export const dynamic = "force-dynamic";

export default async function DivisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const division = getDivision(Number(id));
  if (!division) notFound();

  const votes = getDivisionVotes(division.id);
  const policies = getDivisionPolicies(division.id);
  const aye = votes.filter((v) => v.vote === "aye");
  const no = votes.filter((v) => v.vote === "no");
  const absent = division.possible_turnout ? division.possible_turnout - votes.length : null;

  // Party order fixed by overall size so both bars line up.
  const partyOrder = [...new Set(votes.map((v) => v.party))].sort(
    (x, y) => votes.filter((v) => v.party === y).length - votes.filter((v) => v.party === x).length,
  );
  const max = Math.max(aye.length, no.length, 1);

  return (
    <div className="space-y-8">
      <header>
        <p className="text-sm text-ink-2 tabular">
          {houseLabel(division.house)} · {formatDate(division.date)}
          {division.clock_time ? ` · ${division.clock_time}` : ""}
        </p>
        <h1 className="mt-1 text-2xl font-semibold">{division.name}</h1>
        <p className="mt-2 text-ink-2">
          <strong className="text-ink">{(division.aye_votes ?? 0) > (division.no_votes ?? 0) ? "Passed" : "Not passed"}</strong>{" "}
          {division.aye_votes} to {division.no_votes}
          {absent !== null && absent > 0 ? ` · ${absent} did not vote` : ""}
          {division.rebellions ? ` · ${division.rebellions} voted against their party` : ""}
        </p>
        <a
          href={`https://theyvoteforyou.org.au/divisions/${division.house}/${division.date}/${division.number}`}
          className="mt-2 inline-block text-sm text-accent hover:underline"
        >
          Full debate and summary on They Vote For You →
        </a>
      </header>

      {votes.length > 0 && (
        <section className="card p-5">
          <h2 className="text-xl font-semibold">Votes by party</h2>
          <div className="mt-4 grid grid-cols-[3rem_1fr] items-center gap-x-3 gap-y-3">
            {[
              ["Aye", aye],
              ["No", no],
            ].map(([label, group]) => {
              const g = group as typeof votes;
              return (
                <div key={label as string} className="contents">
                  <span className="text-sm font-medium">{label as string}</span>
                  <div className="flex items-center gap-2">
                    <div style={{ width: `${(g.length / max) * 100}%` }}>
                      <StackedBar
                        segments={partyOrder.map((p) => {
                          const n = g.filter((v) => v.party === p).length;
                          return { key: p, value: n, color: partyColor(p), tip: `${label}: ${p}\n${n} ${n === 1 ? "member" : "members"}` };
                        })}
                      />
                    </div>
                    <span className="text-sm text-ink-2 tabular">{g.length}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
            {partyOrder.map((p) => (
              <li key={p}>
                <PartyBadge name={p} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {policies.length > 0 && (
        <section className="card p-5">
          <h2 className="text-xl font-semibold">Policies this vote counts towards</h2>
          <ul className="mt-3 space-y-1 text-sm">
            {policies.map((p) => (
              <li key={p.id}>
                <Link href={`/policies/${p.id}`} className="link">{capitalise(p.name)}</Link>{" "}
                <span className="text-muted">
                  — policy position: {p.vote.startsWith("aye") ? "Aye" : "No"}
                  {p.vote.endsWith("3") ? " (strong)" : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {division.summary && (
        <section className="card p-5">
          <h2 className="text-xl font-semibold">Summary</h2>
          <p className="mt-3 whitespace-pre-line text-sm text-ink-2">{division.summary.trim()}</p>
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        {[
          ["Aye", aye],
          ["No", no],
        ].map(([label, group]) => (
          <div key={label as string} className="card p-5">
            <h2 className="font-semibold">
              {label as string} <span className="text-muted tabular">({(group as typeof votes).length})</span>
            </h2>
            <ul className="mt-3 space-y-1 text-sm">
              {(group as typeof votes).map((v) => (
                <li key={v.id} className="flex justify-between gap-3">
                  <Link href={`/members/${v.id}`} className="hover:underline">
                    {v.first_name} {v.last_name} <span className="text-muted">({v.electorate})</span>
                  </Link>
                  <PartyBadge name={v.party} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
