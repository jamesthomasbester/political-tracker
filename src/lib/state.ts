import type { StateContact } from "./state-contacts";
import type { VotingInfo } from "./voting";
import { finalTwo, type ResultsStatus, type VecCounted, type VecRow } from "./vec-results";
import "server-only";
import { getDb, hasTable } from "./db";
import { latestByDistrict } from "./candidacy";
import type { HtvCard } from "./htv-cards";

export type KeyDate = { date: string; end?: string; label: string; detail: string };
export type StateElection = {
  id: string;
  jurisdiction: string;
  name: string;
  house: string;
  date: string;
  info: {
    key_dates: KeyDate[];
    key_dates_source: string;
    official_candidates_source: string;
    voting?: VotingInfo | null;
    results?: { status: ResultsStatus; district_url: string } | null;
  };
};
export type ResultRow = { name: string; party: string; votes: number; pct: number };
export type StateContest = {
  district: string;
  contest: string;
  date: string;
  source_url: string;
  tcp_source: string | null;
  first_preferences: ResultRow[];
  after_preferences: ResultRow[];
  two_candidate_preferred: ResultRow[];
};
export type StateMember = { district: string; name: string | null; party: string | null; note: string | null; source_url: string; as_of: string };
export type Source = { label: string; url: string; accessed?: string };
export type StateCandidate = {
  district: string;
  name: string;
  party: string;
  status: "announced" | "nominated";
  /** From the VEC's ballot draw; null until the official list is imported. */
  ballot_position: number | null;
  website: string | null;
  bio: string | null;
  sources: Source[];
  reviewed: boolean;
  listed_by: Source;
  no_longer_listed: boolean;
};

export function getStateElection(id: string): StateElection | undefined {
  const row = getDb().prepare("SELECT * FROM state_elections WHERE id = ?").get(id) as (Omit<StateElection, "info"> & { info: string }) | undefined;
  return row && { ...row, info: JSON.parse(row.info) };
}

export function listStateElections(): StateElection[] {
  return (getDb().prepare("SELECT * FROM state_elections ORDER BY date").all() as (Omit<StateElection, "info"> & { info: string })[]).map(
    (r) => ({ ...r, info: JSON.parse(r.info) }),
  );
}

function parseContest(row: { results: string } & Omit<StateContest, "first_preferences" | "after_preferences" | "two_candidate_preferred">): StateContest {
  const { results, ...rest } = row;
  return { ...rest, ...JSON.parse(results) };
}

/** The most recent contest in each district (a by-election replaces the general election). */
export function latestContests(jurisdiction: string): Map<string, StateContest> {
  const rows = getDb()
    .prepare("SELECT * FROM state_contests WHERE jurisdiction = ? ORDER BY date")
    .all(jurisdiction) as ({ results: string } & StateContest)[];
  return latestByDistrict(rows.map(parseContest));
}

export function districtContests(jurisdiction: string, district: string): StateContest[] {
  return (
    getDb().prepare("SELECT * FROM state_contests WHERE jurisdiction = ? AND district = ? ORDER BY date DESC").all(jurisdiction, district) as ({
      results: string;
    } & StateContest)[]
  ).map(parseContest);
}

export function stateDistricts(jurisdiction: string) {
  return getDb().prepare("SELECT district, region FROM state_districts WHERE jurisdiction = ? ORDER BY district").all(jurisdiction) as {
    district: string;
    region: string | null;
  }[];
}

export function stateMembers(jurisdiction: string): Map<string, StateMember> {
  const rows = getDb().prepare("SELECT * FROM state_members WHERE jurisdiction = ?").all(jurisdiction) as StateMember[];
  return new Map(rows.map((m) => [m.district, m]));
}

export function stateMemberContact(jurisdiction: string, district: string): StateContact | null {
  if (!hasTable("state_member_contacts")) return null;
  const row = getDb().prepare("SELECT * FROM state_member_contacts WHERE jurisdiction = ? AND district = ?").get(jurisdiction, district) as
    | (Omit<StateContact, "links"> & { links: string })
    | undefined;
  return row ? { ...row, links: JSON.parse(row.links) } : null;
}

function parseCandidate(
  r: Omit<StateCandidate, "sources" | "listed_by" | "reviewed" | "no_longer_listed" | "ballot_position"> & {
    sources: string;
    listed_by: string;
    reviewed: number;
    no_longer_listed: number;
    ballot_position?: number | null; // absent from databases built before the column was added
  },
): StateCandidate {
  return {
    ...r,
    ballot_position: r.ballot_position ?? null,
    sources: JSON.parse(r.sources),
    listed_by: JSON.parse(r.listed_by),
    reviewed: !!r.reviewed,
    no_longer_listed: !!r.no_longer_listed,
  };
}

/** Whether the official list is in: every district has nominated candidates. */
export function officialListStatus(candidates: StateCandidate[], districtCount: number): "none" | "partial" | "complete" {
  const districts = new Set(candidates.filter((c) => c.status === "nominated").map((c) => c.district));
  return districts.size === 0 ? "none" : districts.size >= districtCount ? "complete" : "partial";
}

export function stateCandidates(electionId: string, district?: string): StateCandidate[] {
  return (
    getDb()
      .prepare(
        `SELECT * FROM state_candidates WHERE election_id = @id AND (@district IS NULL OR district = @district) AND no_longer_listed = 0
         ORDER BY district, ballot_position IS NULL, ballot_position, name`,
      )
      .all({ id: electionId, district: district ?? null }) as Parameters<typeof parseCandidate>[0][]
  ).map(parseCandidate);
}

export function statePostcodeDistricts(jurisdiction: string, postcode: string) {
  return getDb()
    .prepare("SELECT district, share FROM state_postcodes WHERE jurisdiction = ? AND postcode = ? ORDER BY share DESC")
    .all(jurisdiction, postcode) as { district: string; share: number }[];
}

export function stateSuburbDistricts(jurisdiction: string, locality: string) {
  return getDb()
    .prepare("SELECT district, share FROM state_suburbs WHERE jurisdiction = ? AND locality = ? ORDER BY share DESC")
    .all(jurisdiction, locality) as { district: string; share: number }[];
}

export function stateDistrictPostcodes(jurisdiction: string, district: string) {
  return getDb()
    .prepare("SELECT postcode, share FROM state_postcodes WHERE jurisdiction = ? AND district = ? ORDER BY postcode")
    .all(jurisdiction, district) as { postcode: string; share: number }[];
}

/** Where the count is: "upcoming" until results.status in election.json says otherwise. */
export function resultsStatus(election: StateElection): ResultsStatus {
  return election.info.results?.status ?? "upcoming";
}

export type StateResult = {
  district: string;
  source_url: string;
  fetched_at: string;
  elected: { name: string; party: string } | null;
  counted: VecCounted;
  first_preferences: VecRow[];
  two_candidate_preferred: VecRow[];
  after_preferences: VecRow[];
  /** The final two, from the distribution or the VEC's indicative count; empty until published. */
  final_two: VecRow[];
  /** Elected, or ahead after preferences; null while there are only first preferences. */
  leader: VecRow | { name: string; party: string } | null;
};

/** The VEC's figures for each district of this election, as last fetched. */
export function stateResults(electionId: string): Map<string, StateResult> {
  if (!hasTable("state_results")) return new Map();
  const rows = getDb().prepare("SELECT * FROM state_results WHERE election_id = ?").all(electionId) as Record<string, string | null>[];
  return new Map(
    rows.map((r) => {
      const base = {
        district: r.district!,
        source_url: r.source_url!,
        fetched_at: r.fetched_at!,
        elected: r.elected ? JSON.parse(r.elected) : null,
        counted: JSON.parse(r.counted!),
        first_preferences: JSON.parse(r.first_preferences!),
        two_candidate_preferred: JSON.parse(r.two_candidate_preferred!),
        after_preferences: JSON.parse(r.after_preferences!),
      };
      const two = finalTwo(base);
      return [base.district, { ...base, final_two: two, leader: base.elected ?? two[0] ?? null }];
    }),
  );
}

/** How-to-vote cards registered with the VEC for one district, as last fetched (empty before then). */
export function stateHtvCards(electionId: string, district: string): { cards: HtvCard[]; fetched_at: string | null } {
  if (!hasTable("state_htv_cards")) return { cards: [], fetched_at: null };
  const rows = getDb()
    .prepare("SELECT * FROM state_htv_cards WHERE election_id = ? AND district = ? ORDER BY registered, number")
    .all(electionId, district) as (HtvCard & { fetched_at: string })[];
  return { cards: rows.map(({ fetched_at: _, ...c }) => c), fetched_at: rows[0]?.fetched_at ?? null };
}

export type CardPreferences = { number: number; candidate: string | null; status: "complete" | "first-only"; order: string[] };

/** Reviewed preference orders from one district's how-to-vote cards (empty before any are loaded). */
export function stateHtvPreferences(electionId: string, district: string): CardPreferences[] {
  if (!hasTable("state_htv_preferences")) return [];
  const rows = getDb()
    .prepare("SELECT number, candidate, status, preferences FROM state_htv_preferences WHERE election_id = ? AND district = ? ORDER BY number")
    .all(electionId, district) as { number: number; candidate: string | null; status: CardPreferences["status"]; preferences: string }[];
  return rows.map(({ preferences, ...r }) => ({ ...r, order: JSON.parse(preferences) as string[] }));
}
