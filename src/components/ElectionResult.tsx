import type { Candidate } from "@/lib/queries";
import { party } from "@/lib/format";
import { BarList, Card } from "./ui";
import { DataTable, StackedBar, partyColor } from "./viz";

/** AEC convention: under 6 points is marginal, 6–10 fairly safe, over 10 safe. */
export function marginLabel(margin: number) {
  return margin < 6 ? "marginal" : margin < 10 ? "fairly safe" : "safe";
}

export function finalTwo(results: Candidate[]) {
  return results.filter((c) => c.tcp_pct !== null).sort((a, b) => b.tcp_pct! - a.tcp_pct!);
}

const swing = (n: number | null) => (n === null ? "" : `${n >= 0 ? "+" : ""}${n.toFixed(1)} pts`);

/** One electorate's result: the final two after preferences, then every candidate's first preferences. */
export function ElectionResultCard({ title, results, electionId }: { title: string; results: Candidate[]; electionId: number }) {
  const two = finalTwo(results);
  return (
    <Card title={title} subtitle="Bar colours show each candidate's party.">
      {two.length === 2 && (
        <div className="mb-8">
          <h3 className="text-sm font-semibold">After preferences</h3>
          <div className="mt-3 mb-2 flex justify-between gap-3 text-sm">
            <span>
              <span className="font-semibold tabular">{two[0].tcp_pct!.toFixed(1)}%</span> {two[0].given_name} {two[0].surname}{" "}
              <span className="text-ink-2">({party(two[0].party).short})</span>
            </span>
            <span className="text-right">
              {two[1].given_name} {two[1].surname} <span className="text-ink-2">({party(two[1].party).short})</span>{" "}
              <span className="font-semibold tabular">{two[1].tcp_pct!.toFixed(1)}%</span>
            </span>
          </div>
          <StackedBar
            height={12}
            segments={two.map((c) => ({
              key: String(c.candidate_id),
              value: c.tcp_pct!,
              color: partyColor(c.party),
              tip: `${c.given_name} ${c.surname}, ${c.party}\n${c.tcp_pct}% after preferences (${c.tcp_votes?.toLocaleString()} votes)`,
            }))}
          />
          <p className="mt-2 text-sm text-ink-2">
            Margin {(two[0].tcp_pct! - 50).toFixed(1)} pts, a {marginLabel(two[0].tcp_pct! - 50)} seat.
          </p>
        </div>
      )}

      <h3 className="mb-4 text-sm font-semibold">First preferences</h3>
      <BarList
        items={results.map((c) => ({
          key: String(c.candidate_id),
          label: (
            <>
              {c.given_name} {c.surname}
              {c.elected ? <span className="ml-2 text-xs font-normal text-ink-2">Elected</span> : null}
            </>
          ),
          href: c.person_id ? `/members/${c.person_id}` : undefined,
          value: c.first_pct ?? 0,
          display: `${c.first_pct?.toFixed(1)}%`,
          color: partyColor(c.party),
          sub: c.party,
          subRight: `${c.first_votes?.toLocaleString()} votes${c.first_swing !== null ? ` · ${swing(c.first_swing)}` : ""}`,
          tip: `${c.given_name} ${c.surname}, ${c.party}\n${c.first_pct}% first preferences`,
        }))}
      />
      <DataTable summary="Results as a table">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="py-1 pr-4 font-normal">Candidate</th>
              <th className="py-1 pr-4 font-normal">Party</th>
              <th className="py-1 pr-4 text-right font-normal">Votes</th>
              <th className="py-1 pr-4 text-right font-normal">First pref.</th>
              <th className="py-1 text-right font-normal">Swing</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {results.map((c) => (
              <tr key={c.candidate_id} className="border-b border-line">
                <td className="py-1 pr-4">{c.given_name} {c.surname}</td>
                <td className="py-1 pr-4">{c.party}</td>
                <td className="py-1 pr-4 text-right">{c.first_votes?.toLocaleString()}</td>
                <td className="py-1 pr-4 text-right">{c.first_pct?.toFixed(2)}%</td>
                <td className="py-1 text-right">{c.first_swing === null ? "—" : swing(c.first_swing)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
      <p className="mt-4 text-xs text-muted">
        Source:{" "}
        <a className="link" href={`https://results.aec.gov.au/${electionId}/Website/HouseDefault-${electionId}.htm`}>
          Australian Electoral Commission
        </a>
      </p>
    </Card>
  );
}
