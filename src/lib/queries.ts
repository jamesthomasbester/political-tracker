import "server-only";
import { slugify } from "./format";
import { getDb, hasTable } from "./db";
import { chamberService, withinService, type Span, type Term } from "./eligibility";
import { partyLine, type PartyLine } from "./party-line";

export type Person = {
  id: number;
  first_name: string;
  last_name: string;
  electorate: string;
  house: string;
  party: string;
  rebellions: number | null;
  votes_attended: number | null;
  votes_possible: number | null;
  offices: string | null;
};

export type PolicyPosition = {
  policy_id: number;
  name: string;
  description: string;
  provisional: number;
  agreement: number | null;
  voted: number;
  /** They Vote For You's own category, e.g. "for3" or "not_enough". */
  category: string | null;
};

export type Division = {
  id: number;
  house: string;
  name: string;
  date: string;
  number: number | null;
  clock_time: string | null;
  aye_votes: number | null;
  no_votes: number | null;
  possible_turnout: number | null;
  rebellions: number | null;
  summary: string | null;
  edited: number | null;
};

/** People with a policy comparison row are current members; others only appear in old votes. */
const CURRENT = "p.votes_possible IS NOT NULL";

export function getMeta(): Record<string, string> {
  const rows = getDb().prepare("SELECT key, value FROM meta").all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export function listMembers(opts: { house?: string; q?: string; party?: string } = {}): Person[] {
  const where = [CURRENT];
  const params: Record<string, string> = {};
  if (opts.house) {
    where.push("p.house = @house");
    params.house = opts.house;
  }
  if (opts.party) {
    where.push("p.party = @party");
    params.party = opts.party;
  }
  if (opts.q) {
    where.push("(p.first_name || ' ' || p.last_name LIKE @q OR p.electorate LIKE @q)");
    params.q = `%${opts.q}%`;
  }
  return getDb()
    .prepare(`SELECT p.* FROM people p WHERE ${where.join(" AND ")} ORDER BY p.last_name, p.first_name`)
    .all(params) as Person[];
}

export function listParties(house?: string): { party: string; n: number }[] {
  return getDb()
    .prepare(
      `SELECT party, COUNT(*) AS n FROM people p WHERE ${CURRENT} ${house ? "AND house = ?" : ""}
       GROUP BY party ORDER BY n DESC`,
    )
    .all(...(house ? [house] : [])) as { party: string; n: number }[];
}

export function getPerson(id: number): Person | undefined {
  return getDb().prepare("SELECT * FROM people WHERE id = ?").get(id) as Person | undefined;
}

export type Photo = {
  person_id: number;
  file: string;
  source_url: string;
  artist: string | null;
  credit: string | null;
  license: string;
  license_url: string | null;
};

/** The member's official profile on aph.gov.au, which lists their office addresses, phone numbers and how best to contact them. */
export function officialProfileUrl(personId: number): string | null {
  if (!hasTable("person_aph_ids")) return null;
  const row = getDb().prepare("SELECT aph_id FROM person_aph_ids WHERE person_id = ?").get(personId) as { aph_id: string } | undefined;
  return row ? `https://www.aph.gov.au/Senators_and_Members/Parliamentarian?MPID=${encodeURIComponent(row.aph_id)}` : null;
}

export function getPhoto(personId: number): Photo | undefined {
  return getDb().prepare("SELECT * FROM person_photos WHERE person_id = ?").get(personId) as Photo | undefined;
}

export type ServiceTerm = { house: string; start_date: string; end_date: string | null; reason: string | null };
export type OfficeTerm = { kind: "minister" | "shadow"; role: string; start_date: string; end_date: string | null; corrected: number };

/** Terms in each chamber and ministerial or shadow roles, most recent first. */
export function getCareer(personId: number): { terms: ServiceTerm[]; offices: OfficeTerm[] } {
  const db = getDb();
  return {
    terms: db
      .prepare("SELECT house, start_date, end_date, reason FROM service_terms WHERE person_id = ? ORDER BY start_date DESC")
      .all(personId) as ServiceTerm[],
    offices: db
      .prepare(
        `SELECT kind, role, start_date, end_date, corrected FROM office_terms WHERE person_id = ?
         ORDER BY end_date IS NOT NULL, COALESCE(end_date, start_date) DESC, start_date DESC, role`,
      )
      .all(personId) as OfficeTerm[],
  };
}

export function getPolicyPositions(personId: number): PolicyPosition[] {
  return getDb()
    .prepare(
      `SELECT pp.policy_id, po.name, po.description, po.provisional, pp.agreement, pp.voted, pp.category
       FROM person_policy pp JOIN policies po ON po.id = pp.policy_id
       WHERE pp.person_id = ?
       ORDER BY pp.voted DESC, po.name`,
    )
    .all(personId) as PolicyPosition[];
}

export type MemberVote = Division & { vote: string; party_at_time: string | null; line: PartyLine };

/**
 * A member's recent votes, each compared with how their party colleagues voted
 * in the same division (see src/lib/party-line.ts for the method).
 */
export function getRecentVotes(personId: number, limit = 30): MemberVote[] {
  const rows = getDb()
    .prepare(
      `SELECT d.*, v.vote, v.party AS party_at_time,
         (SELECT COUNT(*) FROM votes c WHERE c.division_id = d.id AND c.party = v.party AND c.person_id != v.person_id AND c.vote = 'aye') AS colleague_aye,
         (SELECT COUNT(*) FROM votes c WHERE c.division_id = d.id AND c.party = v.party AND c.person_id != v.person_id AND c.vote = 'no') AS colleague_no
       FROM votes v
       JOIN divisions d ON d.id = v.division_id
       WHERE v.person_id = ?
       ORDER BY d.date DESC, d.number DESC
       LIMIT ?`,
    )
    .all(personId, limit) as (Division & { vote: string; party_at_time: string | null; colleague_aye: number; colleague_no: number })[];
  return rows.map(({ colleague_aye, colleague_no, ...r }) => ({
    ...r,
    line: partyLine(r.party_at_time, r.vote, { aye: colleague_aye, no: colleague_no }),
  }));
}

export type PairedPosition = {
  policy_id: number;
  name: string;
  a: number | null;
  b: number | null;
};

/** Policies both members have voted on, for side-by-side comparison. */
export function comparePolicies(aId: number, bId: number): PairedPosition[] {
  return getDb()
    .prepare(
      `SELECT po.id AS policy_id, po.name, a.agreement AS a, b.agreement AS b
       FROM policies po
       JOIN person_policy a ON a.policy_id = po.id AND a.person_id = @a AND a.voted = 1
       JOIN person_policy b ON b.policy_id = po.id AND b.person_id = @b AND b.voted = 1
       ORDER BY ABS(a.agreement - b.agreement) DESC, po.name`,
    )
    .all({ a: aId, b: bId }) as PairedPosition[];
}

export type VoteAgreement = { together: number; apart: number };

export function compareVotes(aId: number, bId: number): VoteAgreement {
  return getDb()
    .prepare(
      `SELECT COALESCE(SUM(a.vote = b.vote), 0) AS together, COALESCE(SUM(a.vote != b.vote), 0) AS apart
       FROM votes a JOIN votes b ON b.division_id = a.division_id
       WHERE a.person_id = ? AND b.person_id = ?`,
    )
    .get(aId, bId) as VoteAgreement;
}

export function getDisagreements(aId: number, bId: number, limit = 20) {
  return getDb()
    .prepare(
      `SELECT d.id, d.name, d.date, a.vote AS a_vote, b.vote AS b_vote
       FROM votes a JOIN votes b ON b.division_id = a.division_id
       JOIN divisions d ON d.id = a.division_id
       WHERE a.person_id = ? AND b.person_id = ? AND a.vote != b.vote
       ORDER BY d.date DESC, d.number DESC LIMIT ?`,
    )
    .all(aId, bId, limit) as { id: number; name: string; date: string; a_vote: string; b_vote: string }[];
}

export type PolicyRow = { id: number; name: string; description: string; provisional: number; members: number };

/** Policies ranked by how many current members of a house have a voting record on them. */
export function listPolicies(q?: string, house = "representatives"): PolicyRow[] {
  return getDb()
    .prepare(
      `SELECT po.id, po.name, po.description, po.provisional, COUNT(p.id) AS members
       FROM policies po
       LEFT JOIN person_policy pp ON pp.policy_id = po.id AND pp.voted = 1
       LEFT JOIN people p ON p.id = pp.person_id AND p.house = @house
       WHERE (@q IS NULL OR po.name LIKE @q OR po.description LIKE @q)
       GROUP BY po.id
       HAVING members > 0
       ORDER BY members DESC, po.name`,
    )
    .all({ q: q ? `%${q}%` : null, house }) as PolicyRow[];
}

export function getPolicy(id: number) {
  return getDb().prepare("SELECT * FROM policies WHERE id = ?").get(id) as
    | { id: number; name: string; description: string; provisional: number; last_edited_at: string | null }
    | undefined;
}

export function getPolicyMembers(policyId: number, house: string) {
  return getDb()
    .prepare(
      `SELECT p.id, p.first_name, p.last_name, p.party, p.electorate, pp.agreement, pp.category
       FROM person_policy pp JOIN people p ON p.id = pp.person_id
       WHERE pp.policy_id = ? AND pp.voted = 1 AND p.house = ? AND ${CURRENT}
       ORDER BY pp.agreement DESC`,
    )
    .all(policyId, house) as {
    id: number;
    first_name: string;
    last_name: string;
    party: string;
    electorate: string;
    agreement: number;
    category: string | null;
  }[];
}

export function getPolicyDivisions(policyId: number) {
  return getDb()
    .prepare(
      `SELECT d.*, pd.vote AS policy_vote FROM policy_divisions pd JOIN divisions d ON d.id = pd.division_id
       WHERE pd.policy_id = ? ORDER BY d.date DESC`,
    )
    .all(policyId) as (Division & { policy_vote: string })[];
}

export function getDivision(id: number): Division | undefined {
  return getDb().prepare("SELECT * FROM divisions WHERE id = ?").get(id) as Division | undefined;
}

export function getDivisionVotes(id: number) {
  return getDb()
    .prepare(
      `SELECT p.id, p.first_name, p.last_name, p.party, p.electorate, v.vote
       FROM votes v JOIN people p ON p.id = v.person_id
       WHERE v.division_id = ? ORDER BY p.party, p.last_name`,
    )
    .all(id) as { id: number; first_name: string; last_name: string; party: string; electorate: string; vote: string }[];
}

export function getDivisionPolicies(id: number) {
  return getDb()
    .prepare(
      `SELECT po.id, po.name, pd.vote FROM policy_divisions pd JOIN policies po ON po.id = pd.policy_id
       WHERE pd.division_id = ? ORDER BY po.name`,
    )
    .all(id) as { id: number; name: string; vote: string }[];
}

export function listRecentDivisions(house: string, limit = 50, offset = 0): Division[] {
  return getDb()
    .prepare(
      `SELECT * FROM divisions WHERE house = ? AND EXISTS (SELECT 1 FROM votes v WHERE v.division_id = divisions.id)
       ORDER BY date DESC, number DESC LIMIT ? OFFSET ?`,
    )
    .all(house, limit, offset) as Division[];
}

/** How many listed divisions a chamber has in each calendar year, newest first. */
export function divisionCountsByYear(house: string): { year: string; n: number }[] {
  return getDb()
    .prepare(
      `SELECT substr(date, 1, 4) AS year, COUNT(*) AS n FROM divisions
       WHERE house = ? AND EXISTS (SELECT 1 FROM votes v WHERE v.division_id = divisions.id)
       GROUP BY year ORDER BY year DESC`,
    )
    .all(house) as { year: string; n: number }[];
}

export type PostcodeMatch = { electorate: string; state: string; share: number; member: Person | undefined };

/** Electorates overlapping a postcode, largest share of residents first, with their sitting member. */
export function lookupPostcode(postcode: string): PostcodeMatch[] {
  const rows = getDb()
    .prepare("SELECT electorate, state, share FROM postcode_electorates WHERE postcode = ? ORDER BY share DESC")
    .all(postcode) as { electorate: string; state: string; share: number }[];
  return withMembers(rows);
}

/** Electorates overlapping a suburb (by its full ABS locality name), largest share of residents first. */
export function lookupSuburb(locality: string): PostcodeMatch[] {
  const rows = getDb()
    .prepare("SELECT electorate, state, share FROM suburb_electorates WHERE locality = ? ORDER BY share DESC")
    .all(locality) as { electorate: string; state: string; share: number }[];
  return withMembers(rows);
}

function withMembers(rows: { electorate: string; state: string; share: number }[]): PostcodeMatch[] {
  const member = getDb().prepare(
    `SELECT p.* FROM people p WHERE p.house = 'representatives' AND p.electorate = ? AND ${CURRENT}`,
  );
  return rows.map((r) => ({ ...r, member: member.get(r.electorate) as Person | undefined }));
}

export type Suburb = { locality: string; suburb: string; state: string; electorates: string };

/**
 * Suburbs named exactly `name` (ignoring case), or whose full ABS name is `name`, such as
 * "Richmond (Vic.)". A common name like "Richmond" finds one per state, or more.
 * With `prefix`, matches names starting with `name` instead, for suggestions.
 */
export function findSuburbs(name: string, opts: { state?: string; prefix?: boolean; limit?: number } = {}): Suburb[] {
  // A database published before suburbs were added has no table yet; search by everything else until the next ingest.
  if (!hasTable("suburb_electorates")) return [];
  return getDb()
    .prepare(
      `SELECT locality, suburb, state, GROUP_CONCAT(electorate, ', ') AS electorates
       FROM (SELECT * FROM suburb_electorates ORDER BY share DESC)
       WHERE ${opts.prefix ? "suburb LIKE @like ESCAPE '\\'" : "(suburb = @name OR locality = @name COLLATE NOCASE)"}
         AND (@state IS NULL OR state = @state)
       GROUP BY locality ORDER BY suburb, state, locality LIMIT @limit`,
    )
    .all({
      name,
      like: `${name.replace(/[\\%_]/g, "\\$&")}%`,
      state: opts.state ?? null,
      limit: opts.limit ?? 50,
    }) as Suburb[];
}

/** TVFY names some Senate "electorates" by abbreviation and others in full. */
const SENATE_STATE: Record<string, string[]> = {
  NSW: ["NSW", "New South Wales"],
  VIC: ["Victoria", "VIC"],
  QLD: ["Queensland", "QLD"],
  WA: ["WA", "Western Australia"],
  SA: ["SA", "South Australia"],
  TAS: ["Tasmania", "TAS"],
  ACT: ["ACT", "Australian Capital Territory"],
  NT: ["NT", "Northern Territory"],
};

export function listSenators(state: string): Person[] {
  const names = SENATE_STATE[state] ?? [state];
  return getDb()
    .prepare(
      `SELECT p.* FROM people p WHERE p.house = 'senate' AND ${CURRENT}
       AND p.electorate IN (${names.map(() => "?").join(",")}) ORDER BY p.last_name`,
    )
    .all(...names) as Person[];
}

// ---------- Register of interests ----------

export type InterestStatement = {
  aph_id: string;
  person_id: number | null;
  chamber: string;
  display_name: string;
  last_updated: string | null;
  source_url: string | null;
  method: string;
  unverified: number;
};
export type Interest = { id: number; category: string; holder: string; summary: string };
export type Alteration = { id: number; kind: string; category: string | null; holder: string; details: string; date: string | null };

export function getInterestStatement(personId: number) {
  const db = getDb();
  const statement = db.prepare("SELECT * FROM interest_statements WHERE person_id = ?").get(personId) as
    | InterestStatement
    | undefined;
  if (!statement) return undefined;
  const interests = db
    .prepare("SELECT id, category, holder, summary FROM interests WHERE aph_id = ? ORDER BY id")
    .all(statement.aph_id) as Interest[];
  const alterations = db
    .prepare("SELECT * FROM interest_alterations WHERE aph_id = ? ORDER BY date DESC, id DESC")
    .all(statement.aph_id) as Alteration[];
  return { statement, interests, alterations };
}

/** How many members declared at least one interest in each category. */
export function interestCategoryCounts() {
  return getDb()
    .prepare(
      `SELECT category, COUNT(DISTINCT aph_id) AS members, COUNT(*) AS items
       FROM (SELECT aph_id, category FROM interests UNION ALL SELECT aph_id, category FROM interest_alterations WHERE kind = 'addition')
       WHERE category IS NOT NULL
       GROUP BY category ORDER BY members DESC`,
    )
    .all() as { category: string; members: number; items: number }[];
}

/** Recently notified gifts, travel and other additions, newest first. */
export function recentAlterations(limit = 25) {
  return getDb()
    .prepare(
      `SELECT a.*, p.id AS person_id, p.first_name, p.last_name, p.party, p.house, p.electorate
       FROM interest_alterations a JOIN interest_statements s ON s.aph_id = a.aph_id JOIN people p ON p.id = s.person_id
       WHERE a.date IS NOT NULL
       ORDER BY a.date DESC, a.id DESC LIMIT ?`,
    )
    .all(limit) as (Alteration & { person_id: number; first_name: string; last_name: string; party: string; house: string; electorate: string })[];
}

// ---------- Elections and candidates ----------

export type Candidate = {
  election_id: number;
  candidate_id: number;
  electorate: string;
  state: string;
  given_name: string;
  surname: string;
  party: string;
  party_ab: string | null;
  ballot_position: number | null;
  elected: number;
  sitting: number;
  first_votes: number | null;
  first_pct: number | null;
  first_swing: number | null;
  tcp_votes: number | null;
  tcp_pct: number | null;
  person_id: number | null;
};
export type Election = { id: number; name: string; date: string | null; status: "final" | "upcoming" };

export function latestElection(status: Election["status"]): Election | undefined {
  return getDb().prepare("SELECT * FROM elections WHERE status = ? ORDER BY date DESC, id DESC LIMIT 1").get(status) as
    | Election
    | undefined;
}

export function getElectionCandidates(electionId: number, electorate: string): Candidate[] {
  return getDb()
    .prepare(
      `SELECT * FROM election_candidates WHERE election_id = ? AND electorate = ?
       ORDER BY first_votes DESC, ballot_position, surname`,
    )
    .all(electionId, electorate) as Candidate[];
}

export type AnnouncedCandidate = {
  electorate: string;
  name: string;
  party: string;
  announced: string | null;
  source_url: string;
  person_id: number | null;
};

export function getAnnouncedCandidates(electorate?: string): AnnouncedCandidate[] {
  return getDb()
    .prepare(
      `SELECT * FROM announced_candidates WHERE (@e IS NULL OR electorate = @e) ORDER BY electorate, name`,
    )
    .all({ e: electorate ?? null }) as AnnouncedCandidate[];
}

export type SeatMargin = {
  electorate: string;
  state: string;
  winner: string;
  winner_party: string;
  winner_person_id: number | null;
  runner_up: string;
  runner_up_party: string;
  winner_tcp: number;
  changed_hands: number;
};

/** Every seat at an election by two-candidate-preferred margin, closest first. */
export function seatMargins(electionId: number): SeatMargin[] {
  return getDb()
    .prepare(
      `SELECT w.electorate, w.state,
              w.given_name || ' ' || w.surname AS winner, w.party AS winner_party, w.person_id AS winner_person_id,
              r.given_name || ' ' || r.surname AS runner_up, r.party AS runner_up_party,
              w.tcp_pct AS winner_tcp,
              NOT w.sitting AND EXISTS (SELECT 1 FROM election_candidates x WHERE x.election_id = w.election_id
                AND x.electorate = w.electorate AND x.sitting) AS changed_hands
       FROM election_candidates w
       JOIN election_candidates r ON r.election_id = w.election_id AND r.electorate = w.electorate
         AND r.tcp_votes IS NOT NULL AND r.candidate_id != w.candidate_id
       WHERE w.election_id = ? AND w.elected = 1
       ORDER BY w.tcp_pct`,
    )
    .all(electionId) as SeatMargin[];
}

export function electorateExists(name: string): boolean {
  return !!getDb().prepare("SELECT 1 FROM postcode_electorates WHERE electorate = ? LIMIT 1").get(name);
}

/** The stored spelling of an electorate from another case or a slug ("kooyong" -> "Kooyong"). */
export function canonicalElectorateName(name: string): string | undefined {
  const wanted = slugify(name);
  const rows = getDb().prepare("SELECT DISTINCT electorate FROM postcode_electorates").all() as { electorate: string }[];
  return rows.find((r) => slugify(r.electorate) === wanted)?.electorate;
}

export function electoratePostcodes(name: string) {
  return getDb()
    .prepare("SELECT postcode, share FROM postcode_electorates WHERE electorate = ? ORDER BY postcode")
    .all(name) as { postcode: string; share: number }[];
}

export function memberForElectorate(name: string): Person | undefined {
  return getDb()
    .prepare(`SELECT p.* FROM people p WHERE p.house = 'representatives' AND p.electorate = ? AND ${CURRENT}`)
    .get(name) as Person | undefined;
}

/**
 * Average policy agreement of a party's current MPs and senators. Used as context
 * for candidates who have no voting record of their own.
 */
export function partyPolicyPositions(partyNames: string[]) {
  if (partyNames.length === 0) return [];
  return getDb()
    .prepare(
      `SELECT po.id AS policy_id, po.name, AVG(pp.agreement) AS agreement, COUNT(*) AS members
       FROM person_policy pp JOIN people p ON p.id = pp.person_id JOIN policies po ON po.id = pp.policy_id
       WHERE pp.voted = 1 AND COALESCE(pp.category, '') != 'not_enough'
         AND ${CURRENT} AND p.party IN (${partyNames.map(() => "?").join(",")})
       GROUP BY po.id
       HAVING members >= 3
       ORDER BY ABS(AVG(pp.agreement) - 50) DESC, po.name`,
    )
    .all(...partyNames) as { policy_id: number; name: string; agreement: number; members: number }[];
}

export function partyNamesInParliament(): string[] {
  return (getDb().prepare(`SELECT DISTINCT party FROM people p WHERE ${CURRENT}`).all() as { party: string }[]).map((r) => r.party);
}

/** A person's result at the most recent final election they contested, with the final-two opponent. */
export function getPersonElectionResult(personId: number) {
  const db = getDb();
  const me = db
    .prepare(
      `SELECT c.*, e.name AS election_name FROM election_candidates c JOIN elections e ON e.id = c.election_id
       WHERE c.person_id = ? AND e.status = 'final' ORDER BY e.date DESC LIMIT 1`,
    )
    .get(personId) as (Candidate & { election_name: string }) | undefined;
  if (!me) return undefined;
  const opponent = db
    .prepare(
      `SELECT * FROM election_candidates WHERE election_id = ? AND electorate = ? AND tcp_votes IS NOT NULL AND candidate_id != ?`,
    )
    .get(me.election_id, me.electorate, me.candidate_id) as Candidate | undefined;
  return { me, opponent };
}

// ---------- Policy records, vote by vote ----------

export type PolicyVote = {
  policy_id: number;
  division_id: number;
  date: string;
  name: string;
  policy_vote: string;      // 'aye' | 'no' | 'aye3' | 'no3'
  vote: string | null;      // the member's vote, null if they didn't vote
};

/**
 * Every division in each policy this person could have voted in, with their
 * vote (null = didn't vote). "Could have" = same chamber, inside one of their
 * terms of service minus time as Speaker (src/lib/eligibility.ts; inferred
 * from their own votes if no terms are recorded), and the division's votes
 * are loaded.
 */
export function getPolicyVotes(personId: number): PolicyVote[] {
  const db = getDb();
  const voteDates = db
    .prepare("SELECT DISTINCT d.house, d.date FROM votes v JOIN divisions d ON d.id = v.division_id WHERE v.person_id = ?")
    .all(personId) as { house: string; date: string }[];
  const terms = db
    .prepare("SELECT house, start_date AS \"from\", end_date AS \"to\" FROM service_terms WHERE person_id = ?")
    .all(personId) as (Term & { house: string })[];
  const presiding = db
    .prepare("SELECT house, start_date AS \"from\", end_date AS \"to\" FROM presiding_terms WHERE person_id = ?")
    .all(personId) as (Term & { house: string })[];
  const spans = new Map<string, Span[]>();
  for (const house of new Set([...voteDates, ...terms].map((r) => r.house))) {
    const inHouse = <T extends { house: string }>(rows: T[]) => rows.filter((r) => r.house === house);
    spans.set(house, chamberService(inHouse(terms), inHouse(presiding), inHouse(voteDates).map((r) => r.date)).spans);
  }
  const rows = db
    .prepare(
      `SELECT pd.policy_id, d.id AS division_id, d.date, d.name, d.house, pd.vote AS policy_vote, v.vote
       FROM policy_divisions pd
       JOIN divisions d ON d.id = pd.division_id
       LEFT JOIN votes v ON v.division_id = d.id AND v.person_id = @id
       WHERE EXISTS (SELECT 1 FROM votes x WHERE x.division_id = d.id)
       ORDER BY d.date DESC, d.number DESC`,
    )
    .all({ id: personId }) as (PolicyVote & { house: string })[];
  return rows
    .filter((r) => r.vote !== null || withinService(r.date, spans.get(r.house) ?? []))
    .map(({ house: _house, ...r }) => r);
}

/** State or territory for a member (from their electorate) or senator. */
export function personState(p: Person): string | null {
  if (p.house === "senate") {
    for (const [abbr, names] of Object.entries(SENATE_STATE)) if (names.includes(p.electorate)) return abbr;
    return p.electorate;
  }
  const row = getDb().prepare("SELECT state FROM postcode_electorates WHERE electorate = ? LIMIT 1").get(p.electorate) as
    | { state: string }
    | undefined;
  return row?.state ?? null;
}

// ---------- Donations ----------

export type DonationReturn = {
  id: number;
  event: string;
  event_date: string | null;
  recipient: string;
  electorate: string | null;
  state: string | null;
  party: string | null;
  nil_return: number;
  total_gifts: number;
  donor_count: number;
  total_expenditure: number | null;
};
export type Gift = { donor: string; date: string | null; value: number };

/** A person's candidate election returns, most recent first. */
export function getCandidateReturns(personId: number): DonationReturn[] {
  return getDb()
    .prepare("SELECT * FROM donation_returns WHERE person_id = ? ORDER BY event_date DESC")
    .all(personId) as DonationReturn[];
}

export function getReturnGifts(returnId: number): Gift[] {
  return getDb()
    .prepare("SELECT donor, date, value FROM candidate_donations WHERE return_id = ? ORDER BY date")
    .all(returnId) as Gift[];
}

export function getMpReturns(personId: number) {
  const db = getDb();
  const returns = db
    .prepare("SELECT * FROM mp_returns WHERE person_id = ? ORDER BY financial_year DESC")
    .all(personId) as { financial_year: string; recipient: string; total: number; donor_count: number }[];
  const receipts = db.prepare(
    "SELECT donor, receipt_type, value FROM mp_receipts WHERE financial_year = ? AND recipient = ? ORDER BY value DESC",
  );
  return returns.map((r) => ({
    ...r,
    receipts: receipts.all(r.financial_year, r.recipient) as { donor: string; receipt_type: string; value: number }[],
  }));
}

/** The party branch linked to a member, and how that link was made (see person_party_branch). */
export function getPartyBranch(personId: number): { branch: string; basis: "own-return" | "party-state" } | null {
  return (getDb().prepare("SELECT branch, basis FROM person_party_branch WHERE person_id = ?").get(personId) as
    | { branch: string; basis: "own-return" | "party-state" }
    | undefined) ?? null;
}

export function partyFinancialYears(branch: string): string[] {
  return (
    getDb().prepare("SELECT DISTINCT financial_year FROM party_receipts WHERE party = ? ORDER BY financial_year DESC").all(branch) as {
      financial_year: string;
    }[]
  ).map((r) => r.financial_year);
}

/** A party branch's receipts for one year: donors ranked, plus totals by receipt type. */
export function getPartyReceipts(branch: string, financialYear: string) {
  const db = getDb();
  const donors = db
    .prepare(
      `SELECT donor, SUM(value) AS value, COUNT(*) AS gifts FROM party_receipts
       WHERE party = ? AND financial_year = ? AND receipt_type = 'Donation Received'
       GROUP BY donor ORDER BY value DESC`,
    )
    .all(branch, financialYear) as { donor: string; value: number; gifts: number }[];
  const byType = db
    .prepare(
      `SELECT receipt_type, SUM(value) AS value FROM party_receipts
       WHERE party = ? AND financial_year = ? GROUP BY receipt_type ORDER BY value DESC`,
    )
    .all(branch, financialYear) as { receipt_type: string; value: number }[];
  return { donors, byType };
}

/** Date range of the divisions both members voted in. */
export function sharedVoteRange(aId: number, bId: number) {
  return getDb()
    .prepare(
      `SELECT MIN(d.date) AS first, MAX(d.date) AS last FROM votes a
       JOIN votes b ON b.division_id = a.division_id JOIN divisions d ON d.id = a.division_id
       WHERE a.person_id = ? AND b.person_id = ?`,
    )
    .get(aId, bId) as { first: string | null; last: string | null };
}
