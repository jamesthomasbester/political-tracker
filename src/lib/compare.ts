/**
 * Local methodology (v1) for comparing two members on a policy: only divisions
 * BOTH members voted in count, so both figures cover the same votes and period.
 * For each member, the share of those shared divisions where they voted the way
 * the policy does. No shared divisions = no comparison (never 0%).
 */
export const COMPARE_METHOD = "v1: shared divisions only; share of votes in line with the policy";

type Vote = { policy_id: number; division_id: number; date: string; policy_vote: string; vote: string | null };

export type SharedPolicyComparison = {
  policy_id: number;
  shared: number;
  aInLine: number;
  bInLine: number;
  from: string | null;
  to: string | null;
};

const inLine = (policyVote: string, vote: string) => policyVote.startsWith(vote);

export function comparePolicyVotes(a: Vote[], b: Vote[]): Map<number, SharedPolicyComparison> {
  const bVotes = new Map(b.filter((v) => v.vote !== null).map((v) => [`${v.policy_id}:${v.division_id}`, v.vote!]));
  const out = new Map<number, SharedPolicyComparison>();
  for (const v of a) {
    if (v.vote === null) continue;
    const other = bVotes.get(`${v.policy_id}:${v.division_id}`);
    if (!other) continue;
    const row = out.get(v.policy_id) ?? { policy_id: v.policy_id, shared: 0, aInLine: 0, bInLine: 0, from: null, to: null };
    row.shared++;
    if (inLine(v.policy_vote, v.vote)) row.aInLine++;
    if (inLine(v.policy_vote, other)) row.bInLine++;
    if (!row.from || v.date < row.from) row.from = v.date;
    if (!row.to || v.date > row.to) row.to = v.date;
    out.set(v.policy_id, row);
  }
  return out;
}
