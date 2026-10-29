/**
 * Loads House of Representatives election data from the AEC, plus hand-curated
 * candidate announcements.
 *
 *   npm run ingest:elections
 *
 * data/elections.json lists AEC events. A "final" event loads every candidate's
 * first-preference and two-candidate-preferred result; an "upcoming" event loads
 * the candidate list the AEC publishes once nominations close. When the next
 * election is called, add its event id there with status "upcoming".
 *
 * data/candidates.csv holds candidates announced before that list exists. Every
 * row needs a source_url so readers can check it.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb, setMeta } from "../src/lib/db";
import { parseCsv } from "../src/lib/csv";

let lastGenerated: string | null = null;

type Election = { id: number; name: string; date: string | null; status: "final" | "upcoming"; downloads: string };
type Row = Record<string, string>;

export async function ingestElections(db: Database.Database) {
  setMeta(db, "elections_attempted_at", new Date().toISOString());
  const elections = JSON.parse(fs.readFileSync("data/elections.json", "utf8")) as Election[];
  const findPerson = personMatcher(db);

  for (const e of elections) {
    const rows = e.status === "final" ? await finalResults(e) : await candidateList(e);
    db.transaction(() => {
      db.prepare(
        `INSERT INTO elections (id, name, date, status) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, date = excluded.date, status = excluded.status`,
      ).run(e.id, e.name, e.date, e.status);
      db.prepare("DELETE FROM election_candidates WHERE election_id = ?").run(e.id);
      const insert = db.prepare(`
        INSERT INTO election_candidates (election_id, candidate_id, electorate, state, given_name, surname, party_ab, party,
          ballot_position, elected, sitting, first_votes, first_pct, first_swing, tcp_votes, tcp_pct, person_id)
        VALUES (@election_id, @candidate_id, @electorate, @state, @given_name, @surname, @party_ab, @party,
          @ballot_position, @elected, @sitting, @first_votes, @first_pct, @first_swing, @tcp_votes, @tcp_pct, @person_id)`);
      for (const r of rows) {
        insert.run({ ...r, election_id: e.id, person_id: findPerson(r.given_name, r.surname, r.state, r.electorate) });
      }
    })();
    console.log(`Elections: ${e.name}: ${rows.length} candidates`);
  }

  loadAnnounced(db, findPerson);
  setMeta(db, "elections_updated_at", new Date().toISOString());
  if (lastGenerated) setMeta(db, "elections_source_published_at", lastGenerated);
}

type CandidateRow = {
  candidate_id: number;
  electorate: string;
  state: string;
  given_name: string;
  surname: string;
  party_ab: string | null;
  party: string;
  ballot_position: number | null;
  elected: number;
  sitting: number;
  first_votes: number | null;
  first_pct: number | null;
  first_swing: number | null;
  tcp_votes: number | null;
  tcp_pct: number | null;
};

async function finalResults(e: Election): Promise<CandidateRow[]> {
  const first = (await aecCsv(e, "HouseFirstPrefsByCandidateByVoteTypeDownload")).filter((r) => r.CandidateID !== "999");
  const tcp = await aecCsv(e, "HouseTcpByCandidateByVoteTypeDownload");

  const formal = sumBy(first, (r) => r.DivisionNm, (r) => Number(r.TotalVotes));
  const tcpTotal = sumBy(tcp, (r) => r.DivisionNm, (r) => Number(r.TotalVotes));
  const tcpById = new Map(tcp.map((r) => [r.CandidateID, Number(r.TotalVotes)]));

  return first.map((r) => {
    const votes = Number(r.TotalVotes);
    const tcpVotes = tcpById.get(r.CandidateID) ?? null;
    return {
      ...identity(r),
      ballot_position: Number(r.BallotPosition),
      first_votes: votes,
      first_pct: round((votes / formal.get(r.DivisionNm)!) * 100),
      first_swing: r.Swing === "" ? null : Number(r.Swing),
      tcp_votes: tcpVotes,
      tcp_pct: tcpVotes === null ? null : round((tcpVotes / tcpTotal.get(r.DivisionNm)!) * 100),
    };
  });
}

async function candidateList(e: Election): Promise<CandidateRow[]> {
  return (await aecCsv(e, "HouseCandidatesDownload")).map((r) => ({
    ...identity(r),
    ballot_position: null,
    first_votes: null,
    first_pct: null,
    first_swing: null,
    tcp_votes: null,
    tcp_pct: null,
  }));
}

function identity(r: Row) {
  return {
    candidate_id: Number(r.CandidateID),
    electorate: r.DivisionNm,
    state: r.StateAb,
    given_name: r.GivenNm,
    surname: titleCase(r.Surname),
    party_ab: r.PartyAb || null,
    party: r.PartyNm || "Independent",
    elected: r.Elected === "Y" ? 1 : 0,
    sitting: r.HistoricElected === "Y" ? 1 : 0,
  };
}

/** AEC CSVs start with a one-line banner before the header row. */
async function aecCsv(e: Election, name: string): Promise<Row[]> {
  const url = `${e.downloads}/${name}-${e.id}.csv`;
  const res = await fetch(url, { headers: { "User-Agent": "political-tracker/0.1" } });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  const [banner, header, ...lines] = parseCsv(await res.text());
  // The AEC banner line records when the file was generated, e.g. "Generated:2025-06-16T10:38:40".
  const generated = banner.join(",").match(/Generated:([0-9T:-]+)/)?.[1];
  if (generated) lastGenerated = generated;
  return lines.filter((l) => l.length === header.length).map((l) => Object.fromEntries(header.map((h, i) => [h, l[i]])));
}

/**
 * Link a candidate to a They Vote For You person when they are, or were, an MP.
 * Requires the same name in the same state, so a namesake elsewhere isn't linked.
 */
function personMatcher(db: Database.Database) {
  const people = db.prepare("SELECT id, first_name, last_name, electorate, house FROM people").all() as {
    id: number;
    first_name: string;
    last_name: string;
    electorate: string;
    house: string;
  }[];
  const electorateState = new Map(
    (db.prepare("SELECT DISTINCT electorate, state FROM postcode_electorates").all() as { electorate: string; state: string }[]).map(
      (r) => [r.electorate, r.state],
    ),
  );
  const senateState: Record<string, string> = {
    "New South Wales": "NSW", Victoria: "VIC", Queensland: "QLD", "Western Australia": "WA",
    "South Australia": "SA", Tasmania: "TAS", "Australian Capital Territory": "ACT", "Northern Territory": "NT",
  };
  const stateOf = (p: (typeof people)[number]) =>
    p.house === "senate" ? senateState[p.electorate] ?? p.electorate : electorateState.get(p.electorate);

  return (given: string, surname: string, state: string, electorate?: string): number | null => {
    const first = given.split(" ")[0].toLowerCase();
    const matches = people.filter(
      (p) =>
        p.last_name.toLowerCase() === surname.toLowerCase() &&
        p.first_name.toLowerCase() === first &&
        (stateOf(p) === state || (p.house === "representatives" && p.electorate === electorate)),
    );
    return matches.length === 1 ? matches[0].id : null;
  };
}

function loadAnnounced(db: Database.Database, findPerson: ReturnType<typeof personMatcher>) {
  const [header, ...rows] = parseCsv(fs.readFileSync("data/candidates.csv", "utf8"));
  const stateOf = db.prepare("SELECT state FROM postcode_electorates WHERE electorate = ? LIMIT 1");
  const insert = db.prepare(
    "INSERT INTO announced_candidates (electorate, name, party, announced, source_url, person_id) VALUES (?, ?, ?, ?, ?, ?)",
  );
  db.transaction(() => {
    db.exec("DELETE FROM announced_candidates");
    for (const cells of rows) {
      const r = Object.fromEntries(header.map((h, i) => [h, cells[i]?.trim() ?? ""]));
      if (!r.electorate || !r.name) continue;
      if (!/^https?:\/\//.test(r.source_url)) throw new Error(`data/candidates.csv: ${r.name} has no source_url`);
      const state = (stateOf.get(r.electorate) as { state: string } | undefined)?.state;
      if (!state) throw new Error(`data/candidates.csv: unknown electorate "${r.electorate}"`);
      const [given, ...rest] = r.name.split(" ");
      insert.run(r.electorate, r.name, r.party || "Independent", r.announced || null, r.source_url, findPerson(given, rest.join(" "), state, r.electorate));
    }
  })();
  console.log(`Announced candidates: ${rows.filter((r) => r.some(Boolean)).length}`);
}

// ---------- helpers ----------

function sumBy(rows: Row[], key: (r: Row) => string, value: (r: Row) => number) {
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(key(r), (totals.get(key(r)) ?? 0) + value(r));
  return totals;
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

/** AEC surnames are upper-case ("O'BRIEN", "VAN MANEN", "McBAIN"). */
function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase())
    .replace(/\bMc(\p{L})/gu, (_, ch) => "Mc" + ch.toUpperCase());
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  ingestElections(openWritableDb()).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
