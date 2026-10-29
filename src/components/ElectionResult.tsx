import type { Candidate } from "@/lib/queries";
import { party, formatMargin } from "@/lib/format";
import { Card } from "./ui";
import { ResultTable, TcpBar } from "./StateElection";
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
      <h3 className="mb-2 font-semibold">First preferences</h3>
      <ResultTable
        showSwing
        caption={`${title}, first preferences`}
        rows={results.map((c) => ({
          name: `${c.given_name} ${c.surname}`,
          party: c.party,
          votes: c.first_votes ?? 0,
          pct: c.first_pct ?? 0,
          swing: c.first_swing,
          elected: !!c.elected,
          href: c.person_id ? `/members/${c.person_id}` : undefined,
        }))}
      />

      {two.length === 2 && (
        <div className="mt-8">
          <h3 className="mb-2 font-semibold">After preferences (two-candidate preferred)</h3>
          <TcpBar rows={two.map((c) => ({ name: `${c.given_name} ${c.surname}`, party: c.party, pct: c.tcp_pct! }))} />
          <p className="mt-2 text-sm text-ink-2">
            Margin {formatMargin(two[0].tcp_pct! - 50)} ({party(two[0].party).short}): {marginLabel(two[0].tcp_pct! - 50)} by the
            AEC&apos;s thresholds (under 6 points marginal, 6–10 fairly safe, over 10 safe). This describes this result, not a forecast.
          </p>
        </div>
      )}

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
