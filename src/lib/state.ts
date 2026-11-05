import type { StateContact } from "./state-contacts";
import type { VotingInfo } from "./voting";
import "server-only";
import { getDb, hasTable } from "./db";
import { latestByDistrict } from "./candidacy";

export type KeyDate = { date: string; end?: string; label: string; detail: string };
export type StateElection = {
  id: string;
  jurisdiction: string;
  name: string;
  house: string;
  date: string;
  info: { key_dates: KeyDate[]; key_dates_source: string; official_candidates_source: string; voting?: VotingInfo | null };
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
