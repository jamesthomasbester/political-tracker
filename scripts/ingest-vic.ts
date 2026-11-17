/**
 * Loads the Victorian state election data committed under data/vic/ into SQLite.
 * No network access: refresh the files with the scripts in scripts/vic/.
 *
 *   npm run ingest:vic
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb, setMeta } from "../src/lib/db";
import { csvRecords } from "../src/lib/csv";
import { isSameMember, parseContact } from "../src/lib/state-contacts";
import type { HtvCardsFile } from "../src/lib/htv-cards";
import { isPublishable, type HtvPreferencesFile } from "../src/lib/htv-preferences";

const DIR = "data/vic";
/** Made by scripts/vic/build-contacts.ts from the Parliament of Victoria's contact list. */
const CONTACTS = `${DIR}/member-contacts.csv`;
/** Made by scripts/vic/fetch-live-results.ts during the count. */
const LIVE_RESULTS = `${DIR}/live-results.json`;
/** Made by scripts/vic/fetch-htv-cards.ts while cards are registered. */
const HTV_CARDS = `${DIR}/how-to-vote-cards.json`;
/** Made by scripts/vic/extract-htv-preferences.ts and checked in the local editor. */
const HTV_PREFERENCES = `${DIR}/htv-preferences.json`;
const J = "vic";
const read = (f: string) => JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8"));

export function ingestVic(db: Database.Database) {
  setMeta(db, "vic_attempted_at", new Date().toISOString());
  const election = read("election.json");
  const results = read("results.json") as {
    district: string;
    contest: string;
    date: string;
    source_url: string;
    two_candidate_source?: string;
    first_preferences: unknown[];
    after_preferences: unknown[];
    two_candidate_preferred: unknown[];
  }[];
  const members = read("members.json");
  const candidates = read("candidates.json") as {
    district: string;
    name: string;
    party: string;
    status: string;
    ballot_position?: number | null;
    website: string | null;
    bio: string | null;
    sources: unknown[];
    reviewed: boolean;
    listed_by: unknown;
    no_longer_listed?: boolean;
    photo?: { file: string; credit: string } | null;
  }[];
  const postcodes = csvRecords(fs.readFileSync("data/postcodes-vic.csv", "utf8"));
  const suburbs = csvRecords(fs.readFileSync("data/suburbs-vic.csv", "utf8"));

  db.transaction(() => {
    for (const t of ["state_candidates", "state_members", "state_contests", "state_districts", "state_postcodes", "state_suburbs"]) {
      db.prepare(`DELETE FROM ${t} WHERE ${t === "state_candidates" ? "election_id = ?" : "jurisdiction = ?"}`).run(
        t === "state_candidates" ? election.id : J,
      );
    }
    db.prepare("INSERT OR REPLACE INTO state_elections (id, jurisdiction, name, house, date, info) VALUES (?, ?, ?, ?, ?, ?)").run(
      election.id,
      election.jurisdiction,
      election.name,
      election.house,
      election.date,
      JSON.stringify({
        key_dates: election.key_dates,
        key_dates_source: election.key_dates_source,
        official_candidates_source: election.official_candidates_source,
        voting: election.voting ?? null,
        results: election.results ?? null,
      }),
    );

    const regions = new Map<string, string>();
    const insertPostcode = db.prepare("INSERT INTO state_postcodes (jurisdiction, postcode, district, share) VALUES (?, ?, ?, ?)");
    for (const p of postcodes) {
      regions.set(p.district, p.region);
      insertPostcode.run(J, p.postcode, p.district, Number(p.share));
    }
    const insertSuburb = db.prepare("INSERT INTO state_suburbs (jurisdiction, locality, district, share) VALUES (?, ?, ?, ?)");
    for (const s of suburbs) insertSuburb.run(J, s.locality, s.district, Number(s.share));

    const insertDistrict = db.prepare("INSERT INTO state_districts (jurisdiction, district, region) VALUES (?, ?, ?)");
    for (const d of new Set(results.map((r) => r.district))) insertDistrict.run(J, d, regions.get(d) ?? null);

    const insertContest = db.prepare(
      "INSERT INTO state_contests (jurisdiction, district, contest, date, source_url, tcp_source, results) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const r of results) {
      insertContest.run(J, r.district, r.contest, r.date, r.source_url, r.two_candidate_source ?? null, JSON.stringify({
        first_preferences: r.first_preferences,
        after_preferences: r.after_preferences,
        two_candidate_preferred: r.two_candidate_preferred,
      }));
    }

    const insertMember = db.prepare(
      "INSERT INTO state_members (jurisdiction, district, name, party, note, source_url, as_of) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const m of members.members) insertMember.run(J, m.district, m.name, m.party, m.note, members.source_url, members.as_of);
    for (const v of members.vacancies) insertMember.run(J, v.district, null, null, v.note, v.source_url, v.since);

    db.prepare("DELETE FROM state_member_contacts WHERE jurisdiction = ?").run(J);
    if (fs.existsSync(CONTACTS)) {
      const names = new Map<string, string>(members.members.map((m: { district: string; name: string }) => [m.district, m.name]));
      const insertContact = db.prepare(
        "INSERT INTO state_member_contacts (jurisdiction, district, address, postal, phone, email, links, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const row of csvRecords(fs.readFileSync(CONTACTS, "utf8"))) {
        if (!isSameMember(names.get(row.Electorate) ?? null, row.LastName)) {
          console.warn(`Victoria: skipped contact for ${row.PreferredName} ${row.LastName} (${row.Electorate}): not the sitting member on file`);
          continue;
        }
        const c = parseContact(row);
        insertContact.run(J, row.Electorate, c.address, c.postal, c.phone, c.email, JSON.stringify(c.links), c.updated);
      }
    }

    const insertCandidate = db.prepare(`
      INSERT INTO state_candidates (election_id, district, name, party, status, ballot_position, website, bio, sources, reviewed, listed_by, no_longer_listed, photo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const c of candidates) {
      insertCandidate.run(election.id, c.district, c.name, c.party, c.status, c.ballot_position ?? null, c.website, c.bio, JSON.stringify(c.sources), c.reviewed ? 1 : 0, JSON.stringify(c.listed_by), c.no_longer_listed ? 1 : 0,
        c.photo ? JSON.stringify({ file: c.photo.file, credit: c.photo.credit }) : null);
    }

    db.prepare("DELETE FROM state_results WHERE election_id = ?").run(election.id);
    const live = fs.existsSync(LIVE_RESULTS) ? JSON.parse(fs.readFileSync(LIVE_RESULTS, "utf8")) : null;
    if (live?.election_id === election.id) {
      const insertResult = db.prepare(`
        INSERT INTO state_results (election_id, district, source_url, fetched_at, elected, counted, first_preferences, two_candidate_preferred, after_preferences)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const r of live.results) {
        insertResult.run(election.id, r.district, r.source_url, r.fetched_at, r.elected ? JSON.stringify(r.elected) : null, JSON.stringify(r.counted),
          JSON.stringify(r.first_preferences), JSON.stringify(r.two_candidate_preferred), JSON.stringify(r.after_preferences));
      }
      console.log(`Victoria: ${live.results.length} districts of 2026 results (fetched ${live.fetched_at})`);
    }

    db.prepare("DELETE FROM state_htv_cards WHERE election_id = ?").run(election.id);
    db.prepare("DELETE FROM state_htv_preferences WHERE election_id = ?").run(election.id);
    const htv = fs.existsSync(HTV_CARDS) ? (JSON.parse(fs.readFileSync(HTV_CARDS, "utf8")) as HtvCardsFile) : null;
    if (htv && htv.election_id === election.id) {
      const insertCard = db.prepare(`
        INSERT INTO state_htv_cards (election_id, district, category, registered_by, registered, number, type, url, fetched_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const c of htv.cards) insertCard.run(election.id, c.district, c.category, c.registered_by, c.registered, c.number, c.type, c.url, htv.fetched_at);
      console.log(`Victoria: ${htv.cards.length} how-to-vote cards (fetched ${htv.fetched_at})`);

      // Only reviewed orders, and only for cards still registered at the same address.
      const prefs = fs.existsSync(HTV_PREFERENCES) ? (JSON.parse(fs.readFileSync(HTV_PREFERENCES, "utf8")) as HtvPreferencesFile) : null;
      if (prefs && prefs.election_id === election.id) {
        const current = new Set(htv.cards.map((c) => `${c.district}|${c.number}|${c.url}`));
        const insertPref = db.prepare("INSERT INTO state_htv_preferences (election_id, district, number, candidate, status, preferences) VALUES (?, ?, ?, ?, ?, ?)");
        const shown = prefs.cards.filter(
          (p) => isPublishable(p) && current.has(`${p.district}|${p.number}|${p.url}`),
        );
        for (const p of shown) insertPref.run(election.id, p.district, p.number, p.candidate, p.status, JSON.stringify(p.order));
        console.log(`Victoria: ${shown.length} reviewed card preference orders (of ${prefs.cards.length} cards read)`);
      }
    }
  })();

  setMeta(db, "vic_updated_at", new Date().toISOString());
  console.log(`Victoria: ${results.length} contests, ${members.members.length} members, ${candidates.length} candidates, ${postcodes.length} postcode rows`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  ingestVic(openWritableDb());
}
