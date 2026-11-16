/**
 * Reads a VEC district results page (the layout used for the 2022 election and
 * every by-election since) and compares a new result with the previous contest.
 * Pure functions: scripts/vic/fetch-live-results.ts fetches, the tests feed fixtures.
 *
 * During the count a page has first preferences and, once the VEC has chosen the
 * final two, an indicative two-candidate-preferred count. When the count ends the
 * preference distribution replaces it and the elected member is named.
 */
import { nameKey, party } from "./format";

export type VecRow = { name: string; party: string; votes: number; pct: number };
export type VecCounted = { enrolment: number | null; formal: number | null; informal: number | null; total: number | null; turnout_pct: number | null };
export type VecDistrictResult = {
  district: string;
  elected: { name: string; party: string } | null;
  counted: VecCounted;
  first_preferences: VecRow[];
  /** The VEC's indicative count between the two candidates it expects to finish first and second. */
  two_candidate_preferred: VecRow[];
  /** The full preference distribution, once the count is finished. */
  after_preferences: VecRow[];
};

export function decode(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const num = (s: string | undefined): number | null => {
  const m = s?.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

/** Each table with the section heading above it. */
function sections(page: string): { heading: string; rows: string[][] }[] {
  const out: { heading: string; rows: string[][] }[] = [];
  let heading = "";
  for (const m of page.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>|<table[\s\S]*?<\/table>/g)) {
    if (m[1] !== undefined) heading = decode(m[1]);
    else out.push({ heading, rows: [...m[0].matchAll(/<tr[\s\S]*?<\/tr>/g)].map((r) => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => decode(c[1]))) });
  }
  return out;
}

/** Rows of a candidate table (Candidate | Party | votes | %), largest first, each candidate once. */
function candidateRows(rows: string[][]): VecRow[] {
  if (!/^candidate/i.test(rows[0]?.[0] ?? "")) return [];
  const seen = new Set<string>();
  return rows
    .slice(1)
    .filter((r) => r.length >= 4 && num(r[2]) !== null && !seen.has(r[0]) && (seen.add(r[0]), true))
    .map(([name, p, votes, pct]) => ({ name, party: p || "Independent", votes: num(votes)!, pct: num(pct) ?? 0 }))
    .sort((a, b) => b.votes - a.votes);
}

function stat(page: string, label: RegExp): string | undefined {
  for (const m of page.matchAll(/<p class="list-item-title">([\s\S]*?)<\/p>\s*<p class="list-item-body">([\s\S]*?)<\/p>/g)) {
    if (label.test(decode(m[1]))) return decode(m[2]);
  }
  return undefined;
}

export function parseVecDistrict(page: string): VecDistrictResult {
  const district = decode(page.match(/<h1[^>]*>([\s\S]*?) District results/i)?.[1] ?? "");
  if (!district) throw new Error("No 'District results' heading: not a VEC district results page");

  const electedBlock = page.match(/<h3>\s*Elected member\s*<\/h3>\s*<p>([\s\S]*?)<\/p>/i)?.[1] ?? "";
  const electedName = decode(electedBlock.match(/<b>([\s\S]*?)<\/b>/i)?.[1] ?? "");
  const electedParty = decode(electedBlock.match(/<em>([\s\S]*?)<\/em>/i)?.[1] ?? "");

  const total = stat(page, /^total votes/i);
  const result: VecDistrictResult = {
    district,
    elected: electedName ? { name: electedName, party: electedParty || "Independent" } : null,
    counted: {
      enrolment: num(stat(page, /enrol/i)),
      formal: num(stat(page, /^formal votes/i)),
      informal: num(stat(page, /^informal votes/i)),
      total: num(total),
      turnout_pct: num(total?.match(/\(([\d.]+)%/)?.[1]),
    },
    first_preferences: [],
    two_candidate_preferred: [],
    after_preferences: [],
  };
  for (const s of sections(page)) {
    const rows = candidateRows(s.rows);
    if (!rows.length) continue;
    if (/first preference/i.test(s.heading)) result.first_preferences = rows;
    else if (/distribution|after preferences/i.test(s.heading)) result.after_preferences = rows;
    else if (/two.candidate preferred/i.test(s.heading) && !/voting centre/i.test(s.heading)) result.two_candidate_preferred = rows;
  }
  if (!result.first_preferences.length) throw new Error(`${district}: no first-preference table on the page`);
  return result;
}

/** The final two: the distribution when it ends with two candidates, otherwise the indicative count. */
export function finalTwo(r: Pick<VecDistrictResult, "two_candidate_preferred" | "after_preferences">): VecRow[] {
  if (r.after_preferences.length === 2) return r.after_preferences;
  return r.two_candidate_preferred.length === 2 ? r.two_candidate_preferred : [];
}

type Row = { name: string; party: string; pct: number };
const sameEntity = (a: Row, b: Row) =>
  // Independents are matched by name; party candidates by party, so a new candidate inherits the party's swing.
  party(a.party).short === "Independent" || party(b.party).short === "Independent"
    ? nameKey(a.name) === nameKey(b.name)
    : party(a.party).short === party(b.party).short;

/** Change in first-preference share since the previous contest; null for anyone whose party (or self, if independent) didn't run. */
export function firstPreferenceSwing(current: Row[], previous: Row[]): (number | null)[] {
  return current.map((c) => {
    const p = previous.find((x) => sameEntity(c, x));
    return p ? Math.round((c.pct - p.pct) * 100) / 100 : null;
  });
}

/**
 * Two-candidate-preferred swing towards the current leader, only when the same two
 * parties (or the same independents) were the final two last time; otherwise null.
 */
export function twoCandidateSwing(current: Row[], previous: Row[]): number | null {
  if (current.length !== 2 || previous.length !== 2) return null;
  const [lead, other] = current;
  const prevLead = previous.find((p) => sameEntity(lead, p));
  const prevOther = previous.find((p) => sameEntity(other, p));
  if (!prevLead || !prevOther || prevLead === prevOther) return null;
  return Math.round((lead.pct - prevLead.pct) * 100) / 100;
}

export type ResultsStatus = "upcoming" | "counting" | "final";

/** Seats by party: won (declared) and leading (ahead after preferences, or on first preferences if no final two yet). */
export function seatTally(results: { elected: { party: string } | null; leader: { party: string } | null }[]) {
  const tally = new Map<string, { won: number; leading: number }>();
  for (const r of results) {
    const who = r.elected ?? r.leader;
    if (!who) continue;
    const key = party(who.party).short;
    const t = tally.get(key) ?? { won: 0, leading: 0 };
    if (r.elected) t.won++;
    else t.leading++;
    tally.set(key, t);
  }
  return [...tally.entries()].map(([p, t]) => ({ party: p, ...t, total: t.won + t.leading })).sort((a, b) => b.total - a.total || b.won - a.won);
}
