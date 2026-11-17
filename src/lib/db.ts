import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export const DB_PATH = path.resolve(/*turbopackIgnore: true*/ process.env.DATABASE_PATH ?? "data/tracker.db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS people (
  id              INTEGER PRIMARY KEY,
  first_name      TEXT NOT NULL,
  last_name       TEXT NOT NULL,
  electorate      TEXT NOT NULL,
  house           TEXT NOT NULL,          -- 'representatives' | 'senate'
  party           TEXT NOT NULL,
  rebellions      INTEGER,
  votes_attended  INTEGER,
  votes_possible  INTEGER,
  offices         TEXT                    -- JSON array of current positions
);

CREATE TABLE IF NOT EXISTS policies (
  id              INTEGER PRIMARY KEY,
  name            TEXT NOT NULL,
  description     TEXT NOT NULL,
  provisional     INTEGER NOT NULL DEFAULT 0,
  last_edited_at  TEXT
);

-- How closely a person's votes match a policy position (0-100).
CREATE TABLE IF NOT EXISTS person_policy (
  person_id  INTEGER NOT NULL REFERENCES people(id),
  policy_id  INTEGER NOT NULL REFERENCES policies(id),
  agreement  REAL,
  voted      INTEGER NOT NULL,
  category   TEXT,                       -- TVFY's own label: for3..against3, mixture, not_enough
  PRIMARY KEY (person_id, policy_id)
);

CREATE TABLE IF NOT EXISTS divisions (
  id               INTEGER PRIMARY KEY,
  house            TEXT NOT NULL,
  name             TEXT NOT NULL,
  date             TEXT NOT NULL,
  number           INTEGER,
  clock_time       TEXT,
  aye_votes        INTEGER,
  no_votes         INTEGER,
  possible_turnout INTEGER,
  rebellions       INTEGER,
  summary          TEXT,
  edited           INTEGER                -- 1 = They Vote For You has a written summary; 0 = Hansard text only
);
CREATE INDEX IF NOT EXISTS divisions_date ON divisions(date);

CREATE TABLE IF NOT EXISTS votes (
  division_id INTEGER NOT NULL REFERENCES divisions(id),
  person_id   INTEGER NOT NULL REFERENCES people(id),
  vote        TEXT NOT NULL,              -- 'aye' | 'no'
  party       TEXT,                       -- the member's party at the time of this division (TVFY)
  PRIMARY KEY (division_id, person_id)
);
CREATE INDEX IF NOT EXISTS votes_person ON votes(person_id);

-- Which divisions make up a policy, and which way the policy votes.
CREATE TABLE IF NOT EXISTS policy_divisions (
  policy_id   INTEGER NOT NULL REFERENCES policies(id),
  division_id INTEGER NOT NULL REFERENCES divisions(id),
  vote        TEXT NOT NULL,              -- 'aye' | 'no' | 'aye3' | 'no3' (strong)
  PRIMARY KEY (policy_id, division_id)
);

-- Which electorates each postcode overlaps, by share of residents (see scripts/build_postcodes.py).
CREATE TABLE IF NOT EXISTS postcode_electorates (
  postcode   TEXT NOT NULL,
  electorate TEXT NOT NULL,
  state      TEXT NOT NULL,
  share      REAL NOT NULL,
  PRIMARY KEY (postcode, electorate)
);

-- The same for suburbs and localities. locality is the ABS name, suffixed where a
-- name repeats ("Richmond (Vic.)"); suburb is the plain name people search for.
CREATE TABLE IF NOT EXISTS suburb_electorates (
  locality   TEXT NOT NULL,
  suburb     TEXT NOT NULL COLLATE NOCASE,
  state      TEXT NOT NULL,
  electorate TEXT NOT NULL,
  share      REAL NOT NULL,
  PRIMARY KEY (locality, electorate)
);
CREATE INDEX IF NOT EXISTS suburb_electorates_suburb ON suburb_electorates(suburb);

-- Register of interests (from Peculiar Interests, see scripts/ingest-interests.ts).
CREATE TABLE IF NOT EXISTS interest_statements (
  aph_id         TEXT PRIMARY KEY,
  person_id      INTEGER REFERENCES people(id),
  chamber        TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  last_updated   TEXT,
  source_url     TEXT,
  method         TEXT NOT NULL,          -- 'pdf-text' | 'senate-api' | 'ocr'
  unverified     INTEGER NOT NULL,       -- 1 = transcribed from a scan, not yet checked by a person
  notes          TEXT                    -- JSON array of extraction notes
);
CREATE INDEX IF NOT EXISTS interest_statements_person ON interest_statements(person_id);

CREATE TABLE IF NOT EXISTS interests (
  id        INTEGER PRIMARY KEY,
  aph_id    TEXT NOT NULL REFERENCES interest_statements(aph_id),
  category  TEXT NOT NULL,
  holder    TEXT NOT NULL,               -- 'self' | 'spouse' | 'dependent' | 'unspecified'
  summary   TEXT NOT NULL,               -- the declared fields joined into one line
  fields    TEXT NOT NULL                -- JSON object as declared
);
CREATE INDEX IF NOT EXISTS interests_aph ON interests(aph_id);

-- Additions and deletions notified after the statement was lodged.
CREATE TABLE IF NOT EXISTS interest_alterations (
  id        INTEGER PRIMARY KEY,
  aph_id    TEXT NOT NULL REFERENCES interest_statements(aph_id),
  kind      TEXT NOT NULL,               -- 'addition' | 'deletion'
  category  TEXT,
  holder    TEXT NOT NULL,
  details   TEXT NOT NULL,
  date      TEXT
);
CREATE INDEX IF NOT EXISTS interest_alterations_aph ON interest_alterations(aph_id);

-- Federal elections (AEC), see data/elections.json and scripts/ingest-elections.ts.
CREATE TABLE IF NOT EXISTS elections (
  id      INTEGER PRIMARY KEY,           -- AEC event id
  name    TEXT NOT NULL,
  date    TEXT,
  status  TEXT NOT NULL                  -- 'final' (results in) | 'upcoming' (candidates only)
);

CREATE TABLE IF NOT EXISTS election_candidates (
  election_id      INTEGER NOT NULL REFERENCES elections(id),
  candidate_id     INTEGER NOT NULL,     -- AEC candidate id
  electorate       TEXT NOT NULL,
  state            TEXT NOT NULL,
  given_name       TEXT NOT NULL,
  surname          TEXT NOT NULL,
  party_ab         TEXT,
  party            TEXT NOT NULL,
  ballot_position  INTEGER,
  elected          INTEGER NOT NULL DEFAULT 0,
  sitting          INTEGER NOT NULL DEFAULT 0,  -- held the seat going into the election
  first_votes      INTEGER,
  first_pct        REAL,
  first_swing      REAL,
  tcp_votes        INTEGER,              -- two-candidate preferred (final two only)
  tcp_pct          REAL,
  person_id        INTEGER REFERENCES people(id),
  PRIMARY KEY (election_id, candidate_id)
);
CREATE INDEX IF NOT EXISTS election_candidates_electorate ON election_candidates(electorate);

-- Hand-curated announcements before the AEC list exists (data/candidates.csv).
CREATE TABLE IF NOT EXISTS announced_candidates (
  electorate  TEXT NOT NULL,
  name        TEXT NOT NULL,
  party       TEXT NOT NULL,
  announced   TEXT,
  source_url  TEXT NOT NULL,
  person_id   INTEGER REFERENCES people(id),
  PRIMARY KEY (electorate, name)
);

-- Donations (AEC Transparency Register, see scripts/ingest-donations.ts).
-- Candidate election returns: one per candidate per election or by-election.
CREATE TABLE IF NOT EXISTS donation_returns (
  id                INTEGER PRIMARY KEY,
  event             TEXT NOT NULL,       -- e.g. "2025 Federal Election", "Farrer by-election"
  event_date        TEXT,                -- latest gift date in the event, for ordering
  recipient         TEXT NOT NULL,       -- AEC name, "SURNAME, Given Names"
  electorate        TEXT,
  state             TEXT,
  party             TEXT,                -- party branch as named on the return
  nil_return        INTEGER NOT NULL,
  total_gifts       REAL NOT NULL,
  donor_count       INTEGER NOT NULL,
  total_expenditure REAL,
  person_id         INTEGER REFERENCES people(id)
);
CREATE INDEX IF NOT EXISTS donation_returns_person ON donation_returns(person_id);

-- Gifts itemised on candidate returns (only donors whose gifts total more than the disclosure threshold must be).
CREATE TABLE IF NOT EXISTS candidate_donations (
  return_id  INTEGER NOT NULL REFERENCES donation_returns(id),
  donor      TEXT NOT NULL,
  date       TEXT,
  value      REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS candidate_donations_return ON candidate_donations(return_id);

-- Annual returns lodged by sitting MPs and senators (from 2020-21).
CREATE TABLE IF NOT EXISTS mp_returns (
  financial_year TEXT NOT NULL,
  recipient      TEXT NOT NULL,          -- e.g. "Dr Monique Ryan MP"
  total          REAL NOT NULL,
  donor_count    INTEGER NOT NULL,
  person_id      INTEGER REFERENCES people(id),
  PRIMARY KEY (financial_year, recipient)
);
CREATE TABLE IF NOT EXISTS mp_receipts (
  financial_year TEXT NOT NULL,
  recipient      TEXT NOT NULL,
  donor          TEXT NOT NULL,
  receipt_type   TEXT NOT NULL,
  value          REAL NOT NULL
);

-- What each party branch received, by financial year.
CREATE TABLE IF NOT EXISTS party_receipts (
  financial_year TEXT NOT NULL,
  party          TEXT NOT NULL,
  donor          TEXT NOT NULL,
  receipt_type   TEXT NOT NULL,          -- 'Donation Received' | 'Other Receipt' | 'Subscription' | ...
  value          REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS party_receipts_party ON party_receipts(party, financial_year);

-- Every donation declared in an annual return (parties, associated entities, third parties,
-- campaigners, MPs), all years. Only receipts the recipient declared as "Donation Received".
CREATE TABLE IF NOT EXISTS annual_donations (
  financial_year TEXT NOT NULL,
  recipient      TEXT NOT NULL,
  recipient_type TEXT NOT NULL,          -- 'party' | 'associated-entity' | 'third-party' | 'campaigner' | 'member'
  donor          TEXT NOT NULL,          -- as written on the return
  donor_key      TEXT NOT NULL,          -- see donorKey() in src/lib/donations.ts
  value          REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS annual_donations_year ON annual_donations(financial_year);
CREATE INDEX IF NOT EXISTS annual_donations_donor ON annual_donations(donor_key);
CREATE INDEX IF NOT EXISTS annual_donations_recipient ON annual_donations(recipient);

-- Gifts as donors reported them in their own annual donor returns. Unlike annual_donations
-- (what recipients declared), each has a date. The two sources don't always agree; never add them.
CREATE TABLE IF NOT EXISTS donor_gifts (
  financial_year TEXT NOT NULL,
  donor          TEXT NOT NULL,
  donor_key      TEXT NOT NULL,
  recipient      TEXT NOT NULL,          -- as the donor wrote it
  date           TEXT,                   -- ISO date; NULL when missing or outside the return's financial year
  date_lodged    TEXT,                   -- the date as written, kept when it fell outside the year (a typo or wrong return)
  value          REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS donor_gifts_key ON donor_gifts(donor_key);
CREATE INDEX IF NOT EXISTS donor_gifts_year ON donor_gifts(financial_year);

-- Totals from each annual return (parties, associated entities, significant third parties).
CREATE TABLE IF NOT EXISTS entity_finances (
  financial_year TEXT NOT NULL,
  name           TEXT NOT NULL,
  type           TEXT NOT NULL,
  total_receipts REAL NOT NULL,
  total_payments REAL NOT NULL,
  total_debts    REAL NOT NULL,
  PRIMARY KEY (financial_year, name, type)
);

-- Itemised receipts summed by source; see receiptCategory() in src/lib/donations.ts.
CREATE TABLE IF NOT EXISTS receipt_categories (
  financial_year TEXT NOT NULL,
  recipient      TEXT NOT NULL,
  category       TEXT NOT NULL,          -- 'donation' | 'public-funding' | 'other'
  value          REAL NOT NULL,
  items          INTEGER NOT NULL,
  PRIMARY KEY (financial_year, recipient, category)
);

-- Debts disclosed in annual returns, by creditor.
CREATE TABLE IF NOT EXISTS entity_debts (
  financial_year TEXT NOT NULL,
  name           TEXT NOT NULL,
  creditor       TEXT NOT NULL,
  amount         REAL NOT NULL,
  institution    TEXT                    -- 'Financial Institution' | 'Non Financial Institution'
);
CREATE INDEX IF NOT EXISTS entity_debts_name ON entity_debts(name, financial_year);

-- Wikipedia summaries for donors matched by hand in data/donor-wikipedia.json (CC BY-SA 4.0).
CREATE TABLE IF NOT EXISTS donor_summaries (
  donor_key   TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT,                      -- Wikipedia's short description, e.g. "Australian mining company"
  extract     TEXT NOT NULL,             -- the article's lead paragraph
  url         TEXT NOT NULL,
  fetched_at  TEXT NOT NULL
);

-- Organisations that lodge their own returns, so a donor that is one of them can be labelled:
-- party branches, associated entities (with the parties they're associated with) and third parties.
CREATE TABLE IF NOT EXISTS disclosure_entities (
  name_key   TEXT NOT NULL,              -- donorKey() of the name
  name       TEXT NOT NULL,
  type       TEXT NOT NULL,              -- 'party' | 'associated-entity' | 'third-party' | 'campaigner'
  associated TEXT,                       -- associated entities: the parties named on their returns
  PRIMARY KEY (name_key, type)
);

-- Which party branch a member belongs to, derived from candidate returns.
-- State elections (Victoria first), loaded from data/vic/ by scripts/ingest-vic.ts.
CREATE TABLE IF NOT EXISTS state_elections (
  id           TEXT PRIMARY KEY,          -- 'vic-2026'
  jurisdiction TEXT NOT NULL,             -- 'vic'
  name         TEXT NOT NULL,
  house        TEXT NOT NULL,
  date         TEXT NOT NULL,
  info         TEXT NOT NULL              -- JSON: key dates and sources
);

CREATE TABLE IF NOT EXISTS state_districts (
  jurisdiction TEXT NOT NULL,
  district     TEXT NOT NULL,
  region       TEXT,                      -- upper-house region
  PRIMARY KEY (jurisdiction, district)
);

-- Most recent contest per district (general election, or a later by-election).
CREATE TABLE IF NOT EXISTS state_contests (
  jurisdiction TEXT NOT NULL,
  district     TEXT NOT NULL,
  contest      TEXT NOT NULL,             -- '2022 state election', '2025 Prahran by-election'
  date         TEXT NOT NULL,
  source_url   TEXT NOT NULL,
  tcp_source   TEXT,
  results      TEXT NOT NULL,             -- JSON: first_preferences, after_preferences, two_candidate_preferred
  PRIMARY KEY (jurisdiction, district, contest)
);

-- Published electorate office details for sitting state members.
CREATE TABLE IF NOT EXISTS state_member_contacts (
  jurisdiction TEXT NOT NULL,
  district     TEXT NOT NULL,
  address      TEXT NOT NULL,
  postal       TEXT,
  phone        TEXT NOT NULL,
  email        TEXT NOT NULL,
  links        TEXT NOT NULL,             -- JSON array of { label, url }
  updated      TEXT,
  PRIMARY KEY (jurisdiction, district)
);

CREATE TABLE IF NOT EXISTS state_members (
  jurisdiction TEXT NOT NULL,
  district     TEXT NOT NULL,
  name         TEXT,                      -- null when vacant
  party        TEXT,
  note         TEXT,
  source_url   TEXT NOT NULL,
  as_of        TEXT NOT NULL,
  PRIMARY KEY (jurisdiction, district)
);

CREATE TABLE IF NOT EXISTS state_candidates (
  election_id  TEXT NOT NULL REFERENCES state_elections(id),
  district     TEXT NOT NULL,
  name         TEXT NOT NULL,
  party        TEXT NOT NULL,
  status       TEXT NOT NULL,             -- 'announced' | 'nominated'
  ballot_position INTEGER,                -- from the VEC's ballot draw; NULL until nominated
  website      TEXT,
  bio          TEXT,
  sources      TEXT NOT NULL,             -- JSON array of {label, url}
  reviewed     INTEGER NOT NULL,
  listed_by    TEXT NOT NULL,             -- JSON {label, url, accessed}
  no_longer_listed INTEGER NOT NULL DEFAULT 0,
  photo        TEXT,                      -- JSON {file, credit}; only with the candidate's permission
  PRIMARY KEY (election_id, district, name)
);

CREATE TABLE IF NOT EXISTS state_results (
  election_id  TEXT NOT NULL REFERENCES state_elections(id),
  district     TEXT NOT NULL,
  source_url   TEXT NOT NULL,
  fetched_at   TEXT NOT NULL,
  elected      TEXT,                      -- JSON {name, party}; NULL until the VEC declares the result
  counted      TEXT NOT NULL,             -- JSON {enrolment, formal, informal, total, turnout_pct}
  first_preferences       TEXT NOT NULL,  -- JSON [{name, party, votes, pct}]
  two_candidate_preferred TEXT NOT NULL,  -- JSON, the VEC's indicative count of the final two
  after_preferences       TEXT NOT NULL,  -- JSON, the preference distribution once complete
  PRIMARY KEY (election_id, district)
);

CREATE TABLE IF NOT EXISTS state_htv_cards (
  election_id  TEXT NOT NULL REFERENCES state_elections(id),
  district     TEXT NOT NULL,
  category     TEXT NOT NULL,             -- 'party' | 'independent' | 'non-candidate', as the VEC files them
  registered_by TEXT NOT NULL,
  registered   TEXT NOT NULL,             -- ISO date
  number       INTEGER NOT NULL,          -- the VEC's registration number; a combined card has one across districts
  type         TEXT NOT NULL,             -- 'Single' | 'Combined' | 'Multiple'
  url          TEXT NOT NULL,             -- the VEC's copy; we don't keep the cards themselves
  fetched_at   TEXT NOT NULL,
  PRIMARY KEY (election_id, district, number)
);

-- The lower-house order a how-to-vote card recommends: only orders checked against the card are loaded.
CREATE TABLE IF NOT EXISTS state_htv_preferences (
  election_id  TEXT NOT NULL REFERENCES state_elections(id),
  district     TEXT NOT NULL,
  number       INTEGER NOT NULL,          -- the card's VEC registration number (state_htv_cards.number)
  candidate    TEXT,                      -- whose card it is, or NULL for a non-candidate's card
  status       TEXT NOT NULL,             -- 'complete' | 'first-only'
  preferences  TEXT NOT NULL,             -- JSON array of candidate names, best first
  PRIMARY KEY (election_id, district, number)
);

CREATE TABLE IF NOT EXISTS state_postcodes (
  jurisdiction TEXT NOT NULL,
  postcode     TEXT NOT NULL,
  district     TEXT NOT NULL,
  share        REAL NOT NULL,
  PRIMARY KEY (jurisdiction, postcode, district)
);

CREATE TABLE IF NOT EXISTS state_suburbs (
  jurisdiction TEXT NOT NULL,
  locality     TEXT NOT NULL,
  district     TEXT NOT NULL,
  share        REAL NOT NULL,
  PRIMARY KEY (jurisdiction, locality, district)
);

CREATE TABLE IF NOT EXISTS person_party_branch (
  person_id INTEGER PRIMARY KEY REFERENCES people(id),
  branch    TEXT NOT NULL,
  basis     TEXT                         -- 'own-return': named on their candidate return; 'party-state': same party and state
);

-- Periods of service from OpenAustralia's hand-maintained terms (representatives.csv, senators.csv).
CREATE TABLE IF NOT EXISTS service_terms (
  person_id  INTEGER NOT NULL REFERENCES people(id),
  house      TEXT NOT NULL,               -- 'representatives' | 'senate'
  start_date TEXT NOT NULL,
  end_date   TEXT,                        -- NULL while still in office
  reason     TEXT,                        -- why the term ended, as recorded (defeated, retired, ...)
  PRIMARY KEY (person_id, house, start_date)
);

-- Ministerial and shadow ministerial roles (OpenAustralia ministers.csv, shadow-ministers.csv,
-- with documented corrections from data/ministry-corrections.json).
CREATE TABLE IF NOT EXISTS office_terms (
  person_id  INTEGER NOT NULL REFERENCES people(id),
  kind       TEXT NOT NULL,               -- 'minister' | 'shadow'
  role       TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date   TEXT,                        -- NULL while current
  corrected  INTEGER NOT NULL DEFAULT 0,  -- 1 if the dates come from a correction
  PRIMARY KEY (person_id, kind, role, start_date)
);

-- Each person's official Parliament (APH) ID, from OpenAustralia's people.csv.
CREATE TABLE IF NOT EXISTS person_aph_ids (
  person_id INTEGER PRIMARY KEY REFERENCES people(id),
  aph_id    TEXT NOT NULL
);

-- Openly licensed photos from Wikimedia Commons, matched by APH ID through Wikidata.
CREATE TABLE IF NOT EXISTS person_photos (
  person_id   INTEGER PRIMARY KEY REFERENCES people(id),
  file        TEXT NOT NULL,              -- served path, e.g. /photos/10809.jpg
  source_url  TEXT NOT NULL,              -- the Commons file page
  artist      TEXT,
  credit      TEXT,
  license     TEXT NOT NULL,
  license_url TEXT
);

-- Time in the chair as Speaker (from data/presiding-officers.json).
CREATE TABLE IF NOT EXISTS presiding_terms (
  person_id  INTEGER NOT NULL REFERENCES people(id),
  house      TEXT NOT NULL,
  role       TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date   TEXT,
  PRIMARY KEY (person_id, house, start_date)
);

-- Work expenses from IPEA's quarterly extracts on data.gov.au (see scripts/ingest-expenses.ts).
-- Each published quarter, with its dataset page.
CREATE TABLE IF NOT EXISTS expense_periods (
  period       TEXT PRIMARY KEY,          -- '2026Q03'
  start_date   TEXT NOT NULL,
  end_date     TEXT NOT NULL,
  dataset_url  TEXT NOT NULL
);
-- One person's office as IPEA records it (an office code can be reused, so the name is part of the key).
CREATE TABLE IF NOT EXISTS expense_claimants (
  id           INTEGER PRIMARY KEY,
  key          TEXT NOT NULL UNIQUE,      -- office code|SURNAME|First name|role
  office_code  TEXT NOT NULL,
  full_name    TEXT NOT NULL,
  role         TEXT NOT NULL,             -- 'Parliamentarian', 'Former Prime Minister', ...
  electorate   TEXT,
  state        TEXT,
  party        TEXT,
  person_id    INTEGER REFERENCES people(id)
);
CREATE INDEX IF NOT EXISTS expense_claimants_person ON expense_claimants(person_id);
-- What each office claimed, summed by quarter and category.
CREATE TABLE IF NOT EXISTS expense_totals (
  claimant_id  INTEGER NOT NULL REFERENCES expense_claimants(id),
  period       TEXT NOT NULL,
  category     TEXT NOT NULL,
  subcategory  TEXT NOT NULL,
  amount       REAL NOT NULL,
  items        INTEGER NOT NULL,          -- line items summed
  PRIMARY KEY (claimant_id, period, category, subcategory)
);
CREATE INDEX IF NOT EXISTS expense_totals_period ON expense_totals(period);
-- Money paid back, by the quarter IPEA reported the repayment (it may relate to an earlier claim).
CREATE TABLE IF NOT EXISTS expense_repayments (
  claimant_id  INTEGER NOT NULL REFERENCES expense_claimants(id),
  period       TEXT NOT NULL,
  amount       REAL NOT NULL,
  items        INTEGER NOT NULL,
  PRIMARY KEY (claimant_id, period)
);
`;

let readonlyDb: Database.Database | null = null;

/** Read-only handle for the web app. */
export function getDb(): Database.Database {
  if (!readonlyDb) {
    if (!fs.existsSync(/*turbopackIgnore: true*/ DB_PATH)) {
      throw new Error(
        `No database at ${DB_PATH}. Run "npm run ingest" first.`,
      );
    }
    readonlyDb = new Database(/*turbopackIgnore: true*/ DB_PATH, { readonly: true, fileMustExist: true });
  }
  return readonlyDb;
}

/**
 * Whether the database has a table. The site is built against the last published database,
 * which lacks tables added since; pages check this to show "not loaded yet" rather than error.
 */
export function hasTable(name: string): boolean {
  return !!getDb().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

/** Writable handle for ingestion scripts; creates the schema if needed. */
export function openWritableDb(): Database.Database {
  fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  applySchema(db);
  return db;
}

/** Creates any missing tables and columns (also used by tests on in-memory databases). */
export function applySchema(db: Database.Database) {
  db.exec(SCHEMA);
  migrate(db);
}

/** Columns added after a table was first created (CREATE TABLE IF NOT EXISTS won't add them). */
function migrate(db: Database.Database) {
  const columns = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  if (!columns("state_candidates").includes("photo")) db.exec("ALTER TABLE state_candidates ADD COLUMN photo TEXT");
  if (!columns("divisions").includes("edited")) db.exec("ALTER TABLE divisions ADD COLUMN edited INTEGER");
  if (!columns("person_policy").includes("category")) db.exec("ALTER TABLE person_policy ADD COLUMN category TEXT");
  if (!columns("votes").includes("party")) db.exec("ALTER TABLE votes ADD COLUMN party TEXT");
  if (!columns("donor_gifts").includes("date_lodged")) db.exec("ALTER TABLE donor_gifts ADD COLUMN date_lodged TEXT");
  if (!columns("person_party_branch").includes("basis")) db.exec("ALTER TABLE person_party_branch ADD COLUMN basis TEXT");
  if (!columns("state_candidates").includes("ballot_position")) db.exec("ALTER TABLE state_candidates ADD COLUMN ballot_position INTEGER");
}

export function setMeta(db: Database.Database, key: string, value: string) {
  db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, value);
}
