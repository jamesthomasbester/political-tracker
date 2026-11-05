import "server-only";
import elections from "../../data/elections.json";
import { getDb, hasTable } from "./db";
import { hasPartyRecord, party } from "./format";

/**
 * Party-level statistics for the current parliament: every division after the
 * latest federal election. Votes are grouped by each member's party at the time
 * of the division (TVFY), and "the party majority" follows src/lib/party-line.ts:
 * the member is left out of their own reference group, and ties set no majority.
 */

// Imported, not read from disk at runtime: only data/tracker.db is shipped with the server.
const ELECTIONS: { name: string; date: string }[] = elections;
export const LATEST_ELECTION = ELECTIONS.reduce((a, b) => (b.date > a.date ? b : a));

/** Presiding officers vote by office code, not party. */
const PRESIDING = "('SPK', 'PRES', 'DPRES', 'CWM')";
const IN_A_PARTY = `v.party IS NOT NULL AND v.party NOT LIKE '%Independent%' AND v.party NOT IN ${PRESIDING}`;

export type House = "representatives" | "senate";

export function divisionCount(house: House) {
  return (
    getDb().prepare("SELECT COUNT(*) AS n FROM divisions WHERE house = ? AND date > ?").get(house, LATEST_ELECTION.date) as { n: number }
  ).n;
}

export type SeatGroup = { key: string; label: string; color: string; seats: number; parties: { name: string; seats: number }[] };

/** Party families shown as one colour, in seating order. Each family keeps its parties' names for the tooltip and table. */
const FAMILIES: { key: string; label: string }[] = [
  { key: "labor", label: "Labor" },
  { key: "greens", label: "Greens" },
  { key: "independent", label: "Independents" },
  { key: "other", label: "Other parties and presiding officers" },
  { key: "onenation", label: "One Nation" },
  { key: "nationals", label: "Nationals" },
  { key: "liberal", label: "Liberal, LNP and CLP" },
];

/** Current members of one chamber, grouped by party colour. */
export function seats(house: House): SeatGroup[] {
  const rows = getDb()
    .prepare("SELECT party, COUNT(*) AS n FROM people WHERE house = ? AND votes_possible IS NOT NULL GROUP BY party ORDER BY n DESC")
    .all(house) as { party: string; n: number }[];
  // A party whose colour has no family of its own here counts with the other parties.
  const family = (name: string) => {
    const color = party(name).color;
    return FAMILIES.some((f) => f.key === color) ? color : "other";
  };
  return FAMILIES.map((f) => {
    const parties = rows.filter((r) => family(r.party) === f.key).map((r) => ({ name: r.party, seats: r.n }));
    // Families of several parties are named after the parties actually present ("Liberal and LNP").
    const names = [...new Set(parties.map((p) => party(p.name).short))];
    const label = f.key === "liberal" ? names.join(", ").replace(/, ([^,]+)$/, " and $1") : f.label;
    return { ...f, label, color: `var(--party-${f.key})`, seats: parties.reduce((s, p) => s + p.seats, 0), parties };
  }).filter((g) => g.seats > 0);
}

/** Parties with at least two current members in a chamber: the only ones with colleagues to vote with or against. */
function partiesWithColleagues(house: House): string[] {
  return (
    getDb()
      .prepare(
        "SELECT party FROM people WHERE house = ? AND votes_possible IS NOT NULL GROUP BY party HAVING COUNT(*) >= 2 ORDER BY COUNT(*) DESC",
      )
      .all(house) as { party: string }[]
  )
    .map((r) => r.party)
    .filter(hasPartyRecord);
}

/** Each vote cast this parliament with how the member's party colleagues voted (excluding the member). */
const VOTES_WITH_COLLEAGUES = `
  WITH tally AS (
    SELECT v.division_id, v.party, SUM(v.vote = 'aye') AS aye, SUM(v.vote = 'no') AS no
    FROM votes v JOIN divisions d ON d.id = v.division_id
    WHERE d.date > @since AND ${IN_A_PARTY} GROUP BY v.division_id, v.party
  )
  SELECT v.person_id, v.party, d.house, v.vote,
    t.aye - (v.vote = 'aye') AS aye, t.no - (v.vote = 'no') AS no
  FROM votes v JOIN divisions d ON d.id = v.division_id JOIN tally t ON t.division_id = v.division_id AND t.party = v.party
  WHERE d.date > @since`;

const WITH = "((c.aye > c.no AND c.vote = 'aye') OR (c.no > c.aye AND c.vote = 'no'))";
const AGAINST = "((c.aye > c.no AND c.vote = 'no') OR (c.no > c.aye AND c.vote = 'aye'))";

export type Cohesion = { party: string; house: House; votes: number; with: number; against: number; members: number; rebels: number };

/** For each party in each chamber: votes cast with and against the colleagues' majority. Ties are left out. */
export function cohesion(): Cohesion[] {
  const rows = getDb()
    .prepare(
      `SELECT c.party, c.house, SUM(${WITH}) AS "with", SUM(${AGAINST}) AS against,
         COUNT(DISTINCT c.person_id) AS members, COUNT(DISTINCT CASE WHEN ${AGAINST} THEN c.person_id END) AS rebels
       FROM (${VOTES_WITH_COLLEAGUES}) c GROUP BY c.party, c.house`,
    )
    .all({ since: LATEST_ELECTION.date }) as Omit<Cohesion, "votes">[];
  return (["representatives", "senate"] as House[]).flatMap((house) => {
    const keep = partiesWithColleagues(house);
    return rows
      .filter((r) => r.house === house && keep.includes(r.party))
      .map((r) => ({ ...r, votes: r.with + r.against }))
      .sort((a, b) => keep.indexOf(a.party) - keep.indexOf(b.party));
  });
}

export type Rebel = { id: number; first_name: string; last_name: string; house: House; party: string; against: number; votes: number };

/** Members who most often voted differently from most of their party colleagues this parliament. */
export function rebels(limit = 12): Rebel[] {
  return getDb()
    .prepare(
      `SELECT p.id, p.first_name, p.last_name, c.house, c.party, SUM(${AGAINST}) AS against, SUM(${WITH} OR ${AGAINST}) AS votes
       FROM (${VOTES_WITH_COLLEAGUES}) c JOIN people p ON p.id = c.person_id
       GROUP BY c.person_id, c.party HAVING against > 0 ORDER BY against DESC, votes LIMIT @limit`,
    )
    .all({ since: LATEST_ELECTION.date, limit }) as Rebel[];
}

export type Agreement = { parties: string[]; cells: { a: string; b: string; same: number; both: number }[] };

/**
 * How often two parties' majorities voted the same way, over divisions where both had a majority
 * (at least one member voting, and no tie). Here the majority includes every member, so a party of one counts.
 */
export function agreement(house: House): Agreement {
  const parties = partiesWithColleagues(house);
  const rows = getDb()
    .prepare(
      `SELECT v.division_id AS d, v.party, SUM(v.vote = 'aye') AS aye, SUM(v.vote = 'no') AS no
       FROM votes v JOIN divisions d ON d.id = v.division_id
       WHERE d.house = ? AND d.date > ? AND ${IN_A_PARTY} GROUP BY v.division_id, v.party`,
    )
    .all(house, LATEST_ELECTION.date) as { d: number; party: string; aye: number; no: number }[];
  const majority = new Map<number, Map<string, "aye" | "no">>();
  for (const r of rows) {
    if (r.aye === r.no) continue;
    if (!majority.has(r.d)) majority.set(r.d, new Map());
    majority.get(r.d)!.set(r.party, r.aye > r.no ? "aye" : "no");
  }
  const cells = parties.flatMap((a) =>
    parties.map((b) => {
      let same = 0;
      let both = 0;
      for (const m of majority.values()) {
        const x = m.get(a);
        const y = m.get(b);
        if (!x || !y) continue;
        both++;
        if (x === y) same++;
      }
      return { a, b, same, both };
    }),
  );
  return { parties, cells };
}

export type Participation = { id: number; first_name: string; last_name: string; party: string; voted: number; possible: number };

/**
 * Current members' share of this parliament's divisions in their chamber that they voted in. Only divisions
 * held while they were serving count: a member can have several terms (a party change starts a new one).
 */
export function participationThisParliament(house: House): Participation[] {
  if (!hasTable("service_terms")) return [];
  return getDb()
    .prepare(
      `SELECT p.id, p.first_name, p.last_name, p.party,
         (SELECT COUNT(*) FROM votes v JOIN divisions d ON d.id = v.division_id
          WHERE v.person_id = p.id AND d.house = @house AND d.date > @since) AS voted,
         (SELECT COUNT(*) FROM divisions d WHERE d.house = @house AND d.date > @since AND EXISTS (
            SELECT 1 FROM service_terms t WHERE t.person_id = p.id AND t.house = @house
              AND d.date >= t.start_date AND (t.end_date IS NULL OR d.date <= t.end_date))) AS possible
       FROM people p
       WHERE p.house = @house AND p.votes_possible IS NOT NULL
         AND EXISTS (SELECT 1 FROM service_terms t WHERE t.person_id = p.id AND t.house = @house AND t.end_date IS NULL)`,
    )
    .all({ house, since: LATEST_ELECTION.date }) as Participation[];
}

export type PartyDonations = { key: string; label: string; color: string; value: number; branches: number; donors: number };

/**
 * Declared donations to each party in one year, with every branch added together. Gifts from other
 * parties and associated entities are left out, so money moving between a party's own branches isn't counted twice.
 */
export function donationsByParty(fy: string): PartyDonations[] {
  if (!hasTable("annual_donations") || !hasTable("disclosure_entities")) return [];
  const rows = getDb()
    .prepare(
      `SELECT recipient, SUM(value) AS value, GROUP_CONCAT(DISTINCT donor_key) AS donors FROM annual_donations a
       WHERE financial_year = ? AND recipient_type = 'party'
         AND donor_key NOT IN (SELECT name_key FROM disclosure_entities WHERE type IN ('party', 'associated-entity'))
       GROUP BY recipient`,
    )
    .all(fy) as { recipient: string; value: number; donors: string }[];
  const out = new Map<string, PartyDonations & { donorSet: Set<string> }>();
  for (const r of rows) {
    const p = party(r.recipient);
    const g = out.get(p.short) ?? {
      key: p.short,
      label: p.short,
      color: `var(--party-${p.color})`,
      value: 0,
      branches: 0,
      donors: 0,
      donorSet: new Set<string>(),
    };
    g.value += r.value;
    g.branches++;
    for (const d of r.donors.split(",")) g.donorSet.add(d);
    out.set(p.short, g);
  }
  return [...out.values()].map(({ donorSet, ...g }) => ({ ...g, donors: donorSet.size })).sort((a, b) => b.value - a.value);
}
