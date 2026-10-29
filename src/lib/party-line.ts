/**
 * Local methodology (v1) for flagging a vote against the party. It compares the
 * member's vote with how their party colleagues voted in the same division:
 *  - party = the member's party at the time of the division (from TVFY);
 *  - the member is excluded from their own reference group;
 *  - a tie among colleagues, no colleagues voting, independents and presiding
 *    officers produce no flag.
 * This describes voting differently from most colleagues. It does not establish
 * that a formal party position existed: free (conscience) votes look the same.
 *
 * They Vote For You's own "rebellions" count is shown separately and uses its
 * own methodology.
 */
export type PartyLine =
  | { status: "with"; colleagues: number }
  | { status: "against"; colleagues: number }
  | { status: "tie"; colleagues: number }
  | { status: "no-colleagues" }
  | { status: "not-applicable"; reason: string };

export const PARTY_LINE_METHOD = "v1: party at the time; member excluded; ties, independents and presiding officers not flagged";

export function partyLine(party: string | null, memberVote: string, colleagues: { aye: number; no: number }): PartyLine {
  if (!party) return { status: "not-applicable", reason: "party at the time unknown" };
  if (/independent/i.test(party)) return { status: "not-applicable", reason: "independent" };
  if (/^(SPK|PRES|DPRES|CWM)$/.test(party)) return { status: "not-applicable", reason: "presiding officer" };
  const n = colleagues.aye + colleagues.no;
  if (n === 0) return { status: "no-colleagues" };
  if (colleagues.aye === colleagues.no) return { status: "tie", colleagues: n };
  const majority = colleagues.aye > colleagues.no ? "aye" : "no";
  return { status: memberVote === majority ? "with" : "against", colleagues: n };
}
