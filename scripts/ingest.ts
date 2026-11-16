/**
 * Pulls members, policies, divisions and individual votes from the
 * They Vote For You API (https://theyvoteforyou.org.au/help/data) into SQLite.
 *
 *   TVFY_API_KEY=... npm run ingest -- [--since 2022-07-01] [--skip-divisions]
 *
 * Division details are cached in data/cache/ because they rarely change, so
 * re-runs only fetch new divisions. People and policies are always refetched.
 */
import fs from "node:fs";
import path from "node:path";
import { openWritableDb, setMeta } from "../src/lib/db";
import { loadPostcodes } from "./load-postcodes";
import { ingestInterests } from "./ingest-interests";
import { ingestElections } from "./ingest-elections";
import { ingestDonations } from "./ingest-donations";
import { ingestDonorSummaries } from "./ingest-donor-summaries";
import { ingestVic } from "./ingest-vic";
import { maybeRefreshLiveResults } from "./vic/fetch-live-results";
import { ingestService } from "./ingest-service";
import { ingestPhotos } from "./ingest-photos";
import { ingestExpenses } from "./ingest-expenses";

const API = "https://theyvoteforyou.org.au/api/v1";
const CACHE_DIR = path.resolve("data/cache");
const REQUEST_GAP_MS = 250; // be polite to a volunteer-run service

loadDotEnv();
const KEY = process.env.TVFY_API_KEY;
if (!KEY) {
  console.error("TVFY_API_KEY is not set. Copy .env.example to .env and add your key.");
  process.exit(1);
}

const args = process.argv.slice(2);
const since = argValue("--since") ?? "2022-07-01";
const skipDivisions = args.includes("--skip-divisions");
const onlyPolicyVotes = args.includes("--policy-votes-only");
const onlyPolicies = args.includes("--policies-only");
const onlyVoteParties = args.includes("--vote-parties-from-cache");

// ---------- API types (only the fields we use) ----------

type ApiName = { first: string; last: string };
type ApiMember = {
  id: number;
  name: ApiName;
  electorate: string;
  house: string;
  party: string;
};
// Members inside a division's vote list have a flatter shape.
type ApiVoteMember = {
  id: number;
  person: { id: number };
  first_name: string;
  last_name: string;
  electorate: string;
  party: string;
};
type ApiPolicy = {
  id: number;
  name: string;
  description: string;
  provisional: boolean;
  last_edited_at?: string;
};
type ApiPersonSummary = { id: number; latest_member: ApiMember };
type ApiPerson = ApiPersonSummary & {
  rebellions?: number;
  votes_attended?: number;
  votes_possible?: number;
  offices?: { position: string }[];
  policy_comparisons?: { policy: ApiPolicy; agreement: string | number | null; voted: boolean }[];
};
type ApiDivisionSummary = {
  id: number;
  house: string;
  name: string;
  date: string;
  number?: number;
  clock_time?: string | null;
  aye_votes?: number;
  no_votes?: number;
  possible_turnout?: number;
  rebellions?: number;
  edited?: boolean;
};
type ApiDivision = ApiDivisionSummary & {
  summary?: string;
  votes?: { vote: string; member: ApiVoteMember }[];
};
type ApiPolicyDetail = ApiPolicy & {
  policy_divisions?: { division: ApiDivisionSummary; vote: string; strong?: boolean }[];
  people_comparisons?: { person: { id: number }; agreement: string | number | null; voted: boolean; category?: string }[];
};

// ---------- HTTP ----------

let lastRequest = 0;

async function api<T>(endpoint: string, params: Record<string, string> = {}, cache = false): Promise<T> {
  const cacheFile = path.join(CACHE_DIR, endpoint.replace(/[^a-z0-9]+/gi, "_") + ".json");
  if (cache && fs.existsSync(cacheFile)) {
    return JSON.parse(fs.readFileSync(cacheFile, "utf8")) as T;
  }

  const url = new URL(`${API}/${endpoint}.json`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("key", KEY!);

  for (let attempt = 1; ; attempt++) {
    const wait = lastRequest + REQUEST_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequest = Date.now();

    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.ok) {
      const body = (await res.json()) as T;
      if (cache) {
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        fs.writeFileSync(cacheFile, JSON.stringify(body));
      }
      return body;
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(`API rejected the request (${res.status}). Check TVFY_API_KEY.`);
    }
    if (attempt >= 4) throw new Error(`GET ${endpoint} failed: ${res.status} ${res.statusText}`);
    await sleep(1000 * 2 ** attempt);
  }
}

// ---------- Ingestion ----------

const db = openWritableDb();

const upsertPerson = db.prepare(`
  INSERT INTO people (id, first_name, last_name, electorate, house, party, rebellions, votes_attended, votes_possible, offices)
  VALUES (@id, @first_name, @last_name, @electorate, @house, @party, @rebellions, @votes_attended, @votes_possible, @offices)
  ON CONFLICT(id) DO UPDATE SET
    first_name = excluded.first_name, last_name = excluded.last_name, electorate = excluded.electorate,
    house = excluded.house, party = excluded.party, rebellions = excluded.rebellions,
    votes_attended = excluded.votes_attended, votes_possible = excluded.votes_possible, offices = excluded.offices
`);
// Former members appear in old divisions; record them without overwriting richer rows.
const insertPersonIfMissing = db.prepare(`
  INSERT OR IGNORE INTO people (id, first_name, last_name, electorate, house, party)
  VALUES (@id, @first_name, @last_name, @electorate, @house, @party)
`);
const upsertPolicy = db.prepare(`
  INSERT INTO policies (id, name, description, provisional, last_edited_at)
  VALUES (@id, @name, @description, @provisional, @last_edited_at)
  ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description,
    provisional = excluded.provisional, last_edited_at = excluded.last_edited_at
`);
const upsertPersonPolicy = db.prepare(`
  INSERT INTO person_policy (person_id, policy_id, agreement, voted) VALUES (?, ?, ?, ?)
  ON CONFLICT(person_id, policy_id) DO UPDATE SET agreement = excluded.agreement, voted = excluded.voted
`);
const upsertDivision = db.prepare(`
  INSERT INTO divisions (id, house, name, date, number, clock_time, aye_votes, no_votes, possible_turnout, rebellions, summary, edited)
  VALUES (@id, @house, @name, @date, @number, @clock_time, @aye_votes, @no_votes, @possible_turnout, @rebellions, @summary, @edited)
  ON CONFLICT(id) DO UPDATE SET name = excluded.name, aye_votes = excluded.aye_votes, no_votes = excluded.no_votes,
    possible_turnout = excluded.possible_turnout, rebellions = excluded.rebellions,
    summary = COALESCE(excluded.summary, divisions.summary), edited = COALESCE(excluded.edited, divisions.edited)
`);
const upsertVote = db.prepare(`
  INSERT INTO votes (division_id, person_id, vote, party) VALUES (?, ?, ?, ?)
  ON CONFLICT(division_id, person_id) DO UPDATE SET vote = excluded.vote, party = excluded.party
`);
// TVFY's own category for a person on a policy (including "not_enough"); only for people we hold.
const setCategory = db.prepare("UPDATE person_policy SET category = ? WHERE person_id = ? AND policy_id = ?");
const upsertPolicyDivision = db.prepare(`
  INSERT INTO policy_divisions (policy_id, division_id, vote) VALUES (?, ?, ?)
  ON CONFLICT(policy_id, division_id) DO UPDATE SET vote = excluded.vote
`);

function memberRow(personId: number, m: ApiMember) {
  return {
    id: personId,
    first_name: m.name.first,
    last_name: m.name.last,
    electorate: m.electorate,
    house: m.house,
    party: m.party,
  };
}

function divisionRow(d: ApiDivisionSummary & { summary?: string }) {
  return {
    id: d.id,
    house: d.house,
    name: d.name,
    date: d.date,
    number: d.number ?? null,
    clock_time: d.clock_time ?? null,
    aye_votes: d.aye_votes ?? null,
    no_votes: d.no_votes ?? null,
    possible_turnout: d.possible_turnout ?? null,
    rebellions: d.rebellions ?? null,
    summary: d.summary ?? null,
    edited: d.edited === undefined ? null : d.edited ? 1 : 0,
  };
}

async function ingestPeople() {
  const people = await api<ApiPersonSummary[]>("people");
  console.log(`People: ${people.length} current members`);
  let done = 0;
  for (const summary of people) {
    const p = await api<ApiPerson>(`people/${summary.id}`);
    db.transaction(() => {
      upsertPerson.run({
        ...memberRow(p.id, p.latest_member),
        rebellions: p.rebellions ?? null,
        votes_attended: p.votes_attended ?? null,
        votes_possible: p.votes_possible ?? null,
        offices: JSON.stringify((p.offices ?? []).map((o) => o.position)),
      });
      for (const c of p.policy_comparisons ?? []) {
        upsertPolicy.run(policyRow(c.policy));
        const agreement = c.agreement === null || c.agreement === undefined ? null : Number(c.agreement);
        upsertPersonPolicy.run(p.id, c.policy.id, agreement, c.voted ? 1 : 0);
      }
    })();
    progress("  people", ++done, people.length);
  }
}

function policyRow(p: ApiPolicy) {
  return {
    id: p.id,
    name: p.name,
    description: p.description ?? "",
    provisional: p.provisional ? 1 : 0,
    last_edited_at: p.last_edited_at ?? null,
  };
}

async function ingestPolicies() {
  const policies = await api<ApiPolicy[]>("policies");
  console.log(`Policies: ${policies.length}`);
  let done = 0;
  for (const summary of policies) {
    const p = await api<ApiPolicyDetail>(`policies/${summary.id}`);
    db.transaction(() => {
      upsertPolicy.run(policyRow(p));
      for (const pd of p.policy_divisions ?? []) {
        upsertDivision.run(divisionRow(pd.division));
        const vote = pd.strong && !pd.vote.endsWith("3") ? `${pd.vote}3` : pd.vote;
        upsertPolicyDivision.run(p.id, pd.division.id, vote);
      }
      for (const pc of p.people_comparisons ?? []) setCategory.run(pc.category ?? null, pc.person.id, p.id);
    })();
    progress("  policies", ++done, policies.length);
  }
}

/** The list endpoint caps at 100 results, so split date ranges until each fits. */
async function listDivisions(start: Date, end: Date): Promise<ApiDivisionSummary[]> {
  const found = await api<ApiDivisionSummary[]>("divisions", {
    start_date: isoDate(start),
    end_date: isoDate(end),
  });
  const days = (end.getTime() - start.getTime()) / 86_400_000;
  if (found.length < 100 || days < 1) return found;
  const mid = new Date((start.getTime() + end.getTime()) / 2);
  const nextDay = new Date(mid.getTime() + 86_400_000);
  return [...(await listDivisions(start, mid)), ...(await listDivisions(nextDay, end))];
}

/** Store a division's details and every member's vote on it. */
function saveDivisionVotes(d: ApiDivision) {
  db.transaction(() => {
    upsertDivision.run(divisionRow(d));
    for (const v of d.votes ?? []) {
      const m = v.member;
      insertPersonIfMissing.run({
        id: m.person.id,
        first_name: m.first_name,
        last_name: m.last_name,
        electorate: m.electorate,
        house: d.house,
        party: m.party,
      });
      upsertVote.run(d.id, m.person.id, v.vote, m.party);
    }
  })();
}

/**
 * Policies include divisions from before --since. Fetch votes for those too, so
 * each member's policy record can be broken down vote by vote.
 */
async function ingestPolicyDivisionVotes() {
  const missing = db
    .prepare(
      `SELECT DISTINCT pd.division_id AS id FROM policy_divisions pd
       WHERE NOT EXISTS (SELECT 1 FROM votes v WHERE v.division_id = pd.division_id)`,
    )
    .all() as { id: number }[];
  console.log(`Policy divisions without votes: ${missing.length}`);
  let done = 0;
  for (const { id } of missing) {
    saveDivisionVotes(await api<ApiDivision>(`divisions/${id}`, {}, true));
    progress("  policy divisions", ++done, missing.length);
  }
}

/** Fill votes.party (party at the time of each division) from cached division responses; no network. */
function backfillVotePartiesFromCache() {
  const update = db.prepare("UPDATE votes SET party = ? WHERE division_id = ? AND person_id = ?");
  let n = 0;
  db.transaction(() => {
    for (const f of fs.readdirSync(CACHE_DIR)) {
      if (!/^divisions_\d+\.json$/.test(f)) continue;
      const d = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, f), "utf8")) as ApiDivision;
      for (const v of d.votes ?? []) n += update.run(v.member.party, d.id, v.member.person.id).changes;
    }
  })();
  console.log(`Vote parties backfilled: ${n}`);
}

async function ingestDivisions() {
  const all: ApiDivisionSummary[] = [];
  let cursor = new Date(since);
  const today = new Date();
  while (cursor <= today) {
    const end = new Date(cursor.getFullYear(), cursor.getMonth() + 3, 0); // ~quarterly windows
    all.push(...(await listDivisions(cursor, end < today ? end : today)));
    cursor = new Date(end.getTime() + 86_400_000);
  }
  const unique = [...new Map(all.map((d) => [d.id, d])).values()];
  console.log(`Divisions since ${since}: ${unique.length}`);

  let done = 0;
  for (const summary of unique) {
    saveDivisionVotes(await api<ApiDivision>(`divisions/${summary.id}`, {}, true));
    progress("  divisions", ++done, unique.length);
  }
}

async function main() {
  setMeta(db, "votes_attempted_at", new Date().toISOString());
  if (onlyPolicyVotes) return ingestPolicyDivisionVotes();
  if (onlyPolicies) {
    await ingestPolicies();
    setMeta(db, "policies_updated_at", new Date().toISOString());
    return;
  }
  if (onlyVoteParties) return backfillVotePartiesFromCache();
  loadPostcodes(db);
  await ingestPeople();
  await ingestPolicies();
  if (!skipDivisions) {
    await ingestDivisions();
    await ingestPolicyDivisionVotes();
  }
  await ingestService(db);
  await ingestPhotos(db);
  await ingestInterests(db);
  await ingestElections(db);
  await ingestDonations(db);
  await ingestDonorSummaries(db);
  await ingestExpenses(db);
  await maybeRefreshLiveResults(); // only while the Victorian count is on
  ingestVic(db);
  setMeta(db, "source", "theyvoteforyou");
  setMeta(db, "updated_at", new Date().toISOString());
  console.log("Done.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

// ---------- helpers ----------

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function argValue(flag: string) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

function progress(label: string, n: number, total: number) {
  if (n === total || n % 25 === 0) console.log(`${label}: ${n}/${total}`);
}

function loadDotEnv() {
  if (!fs.existsSync(".env")) return;
  for (const line of fs.readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
