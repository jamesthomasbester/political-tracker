/**
 * Loads political donations from the AEC Transparency Register
 * (https://transparency.aec.gov.au), which publishes every disclosure return
 * as bulk CSV downloads.
 *
 *   npm run ingest:donations
 *
 * Run after `npm run ingest:elections`, so returns can be matched to members.
 *
 * Loaded:
 * - Candidate election returns since the 2022 election, with itemised gifts
 * - Annual returns lodged by MPs and senators themselves
 * - Receipts of each party branch for the three latest financial years
 * - Every donation declared in any annual return, all years, for the donations rankings
 * - Which organisations lodge returns themselves (parties, associated entities, third parties)
 * - Dated gifts from donors' own returns, all years
 * - Each return's totals, its itemised receipts by source, and its debts by creditor
 */
import { unzipSync, strFromU8 } from "fflate";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb, setMeta } from "../src/lib/db";
import { csvRecords } from "../src/lib/csv";
import { party } from "../src/lib/format";
import { donorKey, receiptCategory, recipientType } from "../src/lib/donations";

const DOWNLOADS = "https://transparency.aec.gov.au/Download";
const FIRST_EVENT_YEAR = 2022;
const PARTY_YEARS = 3;

type Row = Record<string, string>;

async function download(name: string): Promise<Record<string, Row[]>> {
  const res = await fetch(`${DOWNLOADS}/${name}`, { headers: { "User-Agent": "political-tracker/0.1" } });
  if (!res.ok) throw new Error(`GET ${name} failed: ${res.status}`);
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  return Object.fromEntries(
    Object.entries(files).map(([path, bytes]) => [
      path
        .split("/")
        .pop()!
        .replace(/\.csv$/i, ""),
      csvRecords(strFromU8(bytes)),
    ]),
  );
}

/** AEC exports contain HTML entities in names ("Shop, Distributive &amp; Allied Employees&#39; Association"). */
function clean(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** "17/02/2026" -> "2026-02-17" */
function isoDate(d: string): string | null {
  const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** "2024-25" or "2004-2005" -> 2024 */
const fyStart = (fy: string) => Number(fy.slice(0, 4));

const inFinancialYear = (date: string, fy: string) => date >= `${fyStart(fy)}-07-01` && date <= `${fyStart(fy) + 1}-06-30`;

const eventYear = (event: string, latestGift: string | null) =>
  Number(event.match(/\b(19|20)\d{2}\b/)?.[0] ?? latestGift?.slice(0, 4) ?? 0);

export async function ingestDonations(db: Database.Database) {
  setMeta(db, "donations_attempted_at", new Date().toISOString());
  const [election, annual] = await Promise.all([download("AllElectionsData"), download("AllAnnualData")]);
  const summaries = election["Senate Groups and Candidate Return Summary"];
  const gifts = election["Senate Groups and Candidate Donations"];
  if (!summaries || !gifts || !annual["Detailed Receipts"]) throw new Error("AEC download is missing expected files");

  // Latest gift date per event, used to order elections and by-elections.
  const eventDate = new Map<string, string>();
  for (const g of gifts) {
    const d = isoDate(g["Date Of Gift"]);
    if (d && d > (eventDate.get(g.Event) ?? "")) eventDate.set(g.Event, d);
  }

  const matchPerson = personMatcher(db);
  const returns = summaries.filter(
    (r) =>
      r["Return Type (Candidate/Senate Group)"] === "Candidate" && eventYear(r.Event, eventDate.get(r.Event) ?? null) >= FIRST_EVENT_YEAR,
  );

  const insertReturn = db.prepare(`
    INSERT INTO donation_returns (event, event_date, recipient, electorate, state, party, nil_return, total_gifts, donor_count, total_expenditure, person_id)
    VALUES (@event, @event_date, @recipient, @electorate, @state, @party, @nil_return, @total_gifts, @donor_count, @total_expenditure, @person_id)`);
  const insertGift = db.prepare("INSERT INTO candidate_donations (return_id, donor, date, value) VALUES (?, ?, ?, ?)");

  // Two candidates can share a surname in one seat (e.g. spouses); those need a first-name match too.
  const surnameKey = (r: Row) => `${r.Event}|${r["Electorate Name"]}|${r.Name.split(",")[0].trim().toUpperCase()}`;
  const surnameCount = new Map<string, number>();
  for (const r of returns) surnameCount.set(surnameKey(r), (surnameCount.get(surnameKey(r)) ?? 0) + 1);

  const giftsByReturn = new Map<string, Row[]>();
  for (const g of gifts) {
    const key = `${g.Event}|${g.Name}`;
    giftsByReturn.set(key, [...(giftsByReturn.get(key) ?? []), g]);
  }

  db.transaction(() => {
    db.exec(`DELETE FROM candidate_donations; DELETE FROM donation_returns; DELETE FROM mp_receipts; DELETE FROM mp_returns;
             DELETE FROM party_receipts; DELETE FROM person_party_branch; DELETE FROM annual_donations;
             DELETE FROM disclosure_entities; DELETE FROM donor_gifts; DELETE FROM entity_finances;
             DELETE FROM receipt_categories; DELETE FROM entity_debts;`);

    for (const r of returns) {
      const info = insertReturn.run({
        event: r.Event,
        event_date: eventDate.get(r.Event) ?? null,
        recipient: r.Name,
        electorate: r["Electorate Name"] || null,
        state: r["Electorate State"] || null,
        party: r["Party Name"] || null,
        nil_return: r["Nil Return"] === "Y" ? 1 : 0,
        total_gifts: Number(r["Total Gift Value"] || 0),
        donor_count: Number(r["Number Of Donors"] || 0),
        total_expenditure: r["Total Electoral Expenditure"] ? Number(r["Total Electoral Expenditure"]) : null,
        person_id: matchPerson.candidate(r.Name, r["Electorate Name"], surnameCount.get(surnameKey(r))! > 1),
      });
      for (const g of giftsByReturn.get(`${r.Event}|${r.Name}`) ?? []) {
        insertGift.run(info.lastInsertRowid, clean(g["Donor Name"]), isoDate(g["Date Of Gift"]), Number(g["Gift Value"] || 0));
      }
    }

    const insertMpReturn = db.prepare(
      "INSERT OR REPLACE INTO mp_returns (financial_year, recipient, total, donor_count, person_id) VALUES (?, ?, ?, ?, ?)",
    );
    for (const r of annual["MemberOfParliamentReturns"] ?? []) {
      insertMpReturn.run(
        r["Financial Year"],
        r.Name,
        Number(r["Total Donations Received"] || 0),
        Number(r["Number of Donors"] || 0),
        matchPerson.mp(r.Name),
      );
    }

    const receipts = annual["Detailed Receipts"];
    const insertMpReceipt = db.prepare(
      "INSERT INTO mp_receipts (financial_year, recipient, donor, receipt_type, value) VALUES (?, ?, ?, ?, ?)",
    );
    for (const r of receipts.filter((r) => /^Member of|Senator/i.test(r["Return Type"]))) {
      insertMpReceipt.run(
        r["Financial Year"],
        r["Recipient Name"],
        clean(r["Received From"]),
        r["Receipt Type"] || "Unspecified",
        Number(r.Value || 0),
      );
    }

    const partyRows = receipts.filter((r) => r["Return Type"] === "Political Party Return");
    const latestYear = Math.max(...partyRows.map((r) => fyStart(r["Financial Year"])));
    const insertPartyReceipt = db.prepare(
      "INSERT INTO party_receipts (financial_year, party, donor, receipt_type, value) VALUES (?, ?, ?, ?, ?)",
    );
    for (const r of partyRows.filter((r) => fyStart(r["Financial Year"]) > latestYear - PARTY_YEARS)) {
      insertPartyReceipt.run(
        r["Financial Year"],
        r["Recipient Name"],
        clean(r["Received From"]),
        r["Receipt Type"] || "Unspecified",
        Number(r.Value || 0),
      );
    }

    // Only what the recipient declared as a donation. Other receipts include public funding,
    // investment income, loans and commercial payments, which would swamp the rankings.
    const insertDonation = db.prepare(
      "INSERT INTO annual_donations (financial_year, recipient, recipient_type, donor, donor_key, value) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const r of receipts) {
      const type = recipientType(r["Return Type"]);
      if (r["Receipt Type"] !== "Donation Received" || !type) continue;
      const donor = clean(r["Received From"]);
      insertDonation.run(r["Financial Year"], clean(r["Recipient Name"]), type, donor, donorKey(donor), Number(r.Value || 0));
    }
    loadDisclosureEntities(db, annual);
    loadDonorGifts(db, annual["Donations Made"] ?? []);
    loadFinances(db, annual, receipts);

    assignPartyBranches(db);
  })();

  const counts = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM donation_returns) r, (SELECT COUNT(*) FROM donation_returns WHERE person_id IS NOT NULL) m,
       (SELECT COUNT(*) FROM candidate_donations) g, (SELECT COUNT(*) FROM party_receipts) p, (SELECT COUNT(*) FROM annual_donations) a`,
    )
    .get() as { r: number; m: number; g: number; p: number; a: number };
  setMeta(db, "donations_updated_at", new Date().toISOString());
  console.log(
    `Donations: ${counts.r} candidate returns (${counts.m} matched to members), ${counts.g} itemised gifts, ${counts.p} party receipts, ${counts.a} declared donations in annual returns`,
  );
}

/** Gifts as donors reported them; the only annual source with a date on each gift. */
function loadDonorGifts(db: Database.Database, rows: Row[]) {
  const insert = db.prepare(
    "INSERT INTO donor_gifts (financial_year, donor, donor_key, recipient, date, date_lodged, value) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  let outside = 0;
  for (const r of rows) {
    const donor = clean(r["Donor Name"]);
    const date = isoDate(r.Date);
    // A return covers one financial year, so a date outside it (2106 for 2016, or last year's gift) can't be placed on a timeline.
    const inYear = !date || inFinancialYear(date, r["Financial Year"]);
    if (!inYear) outside++;
    insert.run(
      r["Financial Year"],
      donor,
      donorKey(donor),
      clean(r["Donation Made To"]),
      inYear ? date : null,
      inYear ? null : date,
      Number(r.Value || 0),
    );
  }
  console.log(`Donor gifts dated outside their return's financial year (date not used): ${outside}`);
}

/** Each return's totals, its itemised receipts summed by source, and its debts. */
function loadFinances(db: Database.Database, annual: Record<string, Row[]>, receipts: Row[]) {
  const insertTotals = db.prepare(
    `INSERT OR REPLACE INTO entity_finances (financial_year, name, type, total_receipts, total_payments, total_debts)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const sources: [string, string][] = [
    ["Party Returns", "party"],
    ["Associated Entity Returns", "associated-entity"],
    ["Significant Third Party Returns", "third-party"],
  ];
  for (const [file, type] of sources) {
    for (const r of annual[file] ?? []) {
      insertTotals.run(
        r["Financial Year"],
        clean(r.Name),
        type,
        Number(r["Total Receipts"] || 0),
        Number(r["Total Payments"] || 0),
        Number(r["Total Debts"] || 0),
      );
    }
  }

  const sums = new Map<string, { fy: string; recipient: string; category: string; value: number; items: number }>();
  for (const r of receipts) {
    if (recipientType(r["Return Type"]) === "member") continue;
    const recipient = clean(r["Recipient Name"]);
    const category = receiptCategory(r["Receipt Type"], clean(r["Received From"]));
    const key = `${r["Financial Year"]}|${recipient}|${category}`;
    const row = sums.get(key) ?? { fy: r["Financial Year"], recipient, category, value: 0, items: 0 };
    row.value += Number(r.Value || 0);
    row.items++;
    sums.set(key, row);
  }
  const insertCategory = db.prepare(
    "INSERT INTO receipt_categories (financial_year, recipient, category, value, items) VALUES (?, ?, ?, ?, ?)",
  );
  for (const r of sums.values()) insertCategory.run(r.fy, r.recipient, r.category, r.value, r.items);

  const insertDebt = db.prepare("INSERT INTO entity_debts (financial_year, name, creditor, amount, institution) VALUES (?, ?, ?, ?, ?)");
  for (const r of annual["Detailed Debts"] ?? []) {
    insertDebt.run(
      r["Financial Year"],
      clean(r.Name),
      clean(r["Creditor Name"]),
      Number(r["Amount owed"] || 0),
      r["Financial or Non-financial institution"] || null,
    );
  }
}

/**
 * Organisations that lodge returns themselves, from the AEC's return lists. Associated entities
 * carry the parties named on their latest return, so the rankings can say whose they are.
 */
function loadDisclosureEntities(db: Database.Database, annual: Record<string, Row[]>) {
  const insert = db.prepare("INSERT OR REPLACE INTO disclosure_entities (name_key, name, type, associated) VALUES (?, ?, ?, ?)");
  const oldestFirst = (rows: Row[] = []) => [...rows].sort((a, b) => fyStart(a["Financial Year"]) - fyStart(b["Financial Year"]));
  // Oldest first, so the latest return's name and associations win.
  for (const r of oldestFirst(annual["Party Returns"])) insert.run(donorKey(clean(r.Name)), clean(r.Name), "party", null);
  for (const r of oldestFirst(annual["Associated Entity Returns"])) {
    const parties = r.AssociatedParties.split(";")
      .map((p) => clean(p))
      .filter(Boolean);
    insert.run(donorKey(clean(r.Name)), clean(r.Name), "associated-entity", parties.length ? JSON.stringify(parties) : null);
  }
  for (const r of oldestFirst([...(annual["Significant Third Party Returns"] ?? []), ...(annual["Third Party Returns"] ?? [])])) {
    const type = /campaigner/i.test(`${r["Return Type"] ?? ""} ${r.ClientType ?? ""}`) ? "campaigner" : "third-party";
    insert.run(donorKey(clean(r.Name)), clean(r.Name), type, null);
  }
}

/** Formal first names on returns vs the short forms members are known by. */
const NICKNAMES: Record<string, string[]> = {
  anthony: ["tony"],
  antony: ["tony"],
  antonio: ["tony"],
  robert: ["bob", "rob"],
  james: ["jim", "jimmy"],
  william: ["bill", "will"],
  michael: ["mike"],
  richard: ["dick", "rick"],
  edward: ["ted", "ed"],
  joseph: ["joe"],
  daniel: ["dan"],
  matthew: ["matt"],
  patrick: ["pat"],
  christopher: ["chris"],
  nicholas: ["nick"],
  benjamin: ["ben"],
  samuel: ["sam"],
  thomas: ["tom"],
  andrew: ["andy"],
  catherine: ["kate", "cathy"],
  katherine: ["kate"],
  elizabeth: ["liz", "libby"],
  jennifer: ["jenny"],
  susan: ["sue"],
  deborah: ["deb"],
  patricia: ["trish"],
  rebecca: ["bec"],
  penelope: ["penny"],
};
const firstNameForms = (n: string) => [n.toLowerCase(), ...(NICKNAMES[n.toLowerCase()] ?? [])];

/** Link returns to They Vote For You people. */
function personMatcher(db: Database.Database) {
  const fromCandidates = db.prepare(
    `SELECT DISTINCT c.person_id FROM election_candidates c JOIN elections e ON e.id = c.election_id
     WHERE c.person_id IS NOT NULL AND c.electorate = ? AND upper(c.surname) = ?`,
  );
  const fromMembers = db.prepare("SELECT id FROM people WHERE house = 'representatives' AND electorate = ? AND upper(last_name) = ?");
  const firstName = db.prepare("SELECT first_name FROM people WHERE id = ?");
  // Current members first, so a former member with the same name doesn't make a match ambiguous.
  const people = db
    .prepare("SELECT id, first_name, last_name, votes_possible IS NOT NULL AS current FROM people ORDER BY current DESC")
    .all() as {
    id: number;
    first_name: string;
    last_name: string;
    current: number;
  }[];

  return {
    /** Candidate returns name people "SURNAME, Given Names" (legal names, so "James" not "Jim"). */
    candidate(name: string, electorate: string, surnameShared: boolean): number | null {
      const [surname, given = ""] = name.split(",").map((s) => s.trim());
      if (!electorate) return null;
      for (const stmt of [fromCandidates, fromMembers]) {
        const rows = stmt.all(electorate, surname.toUpperCase()) as { person_id?: number; id?: number }[];
        if (rows.length !== 1) continue;
        const id = (rows[0].person_id ?? rows[0].id)!;
        if (surnameShared) {
          const first = (firstName.get(id) as { first_name: string }).first_name.toLowerCase();
          if (!firstNameForms(given.split(" ")[0]).includes(first)) return null;
        }
        return id;
      }
      return null;
    },
    /** MP returns use display names: "Hon Andrew Gee MP", "Ms Zali Steggall OAM MP". */
    mp(name: string): number | null {
      const words = name
        .replace(/\(.*?\)/g, "")
        .split(/\s+/)
        .filter(
          (w) => w && !/^(Dr|Hon|The|Ms|Mr|Mrs|Miss|Senator|Prof|MP|OAM|AM|AO|AC|CSC|RFD|PSM|APM|DSC|MG)$/i.test(w.replace(/\./g, "")),
        );
      const full = words.join(" ").toLowerCase();
      const forms = firstNameForms(words[0] ?? "");
      const hits = people.filter((p) => full.endsWith(` ${p.last_name.toLowerCase()}`) && forms.includes(p.first_name.toLowerCase()));
      // Prefer a unique current member; otherwise a unique former one.
      const now = hits.filter((h) => h.current);
      if (now.length === 1) return now[0].id;
      return hits.length === 1 ? hits[0].id : null;
    },
  };
}

/**
 * Each member's party branch: from their own most recent candidate return, or
 * else the branch most of their party's candidates in their state used.
 */
function assignPartyBranches(db: Database.Database) {
  const own = db
    .prepare(
      `SELECT person_id, party FROM donation_returns
       WHERE person_id IS NOT NULL AND party IS NOT NULL AND party NOT LIKE 'Independent%'
       ORDER BY event_date`,
    )
    .all() as { person_id: number; party: string }[];
  const branch = new Map<number, string>();
  for (const r of own) branch.set(r.person_id, r.party); // later rows overwrite earlier ones

  const byPartyState = new Map<string, Map<string, number>>();
  for (const r of db.prepare("SELECT party, state FROM donation_returns WHERE party IS NOT NULL AND state IS NOT NULL").all() as {
    party: string;
    state: string;
  }[]) {
    const key = `${party(r.party).short}|${r.state}`;
    const counts = byPartyState.get(key) ?? new Map<string, number>();
    counts.set(r.party, (counts.get(r.party) ?? 0) + 1);
    byPartyState.set(key, counts);
  }

  const people = db.prepare("SELECT id, house, electorate, party FROM people WHERE votes_possible IS NOT NULL").all() as {
    id: number;
    house: string;
    electorate: string;
    party: string;
  }[];
  const repState = db.prepare("SELECT state FROM postcode_electorates WHERE electorate = ? LIMIT 1");
  const senateState: Record<string, string> = {
    "New South Wales": "NSW",
    Victoria: "VIC",
    Queensland: "QLD",
    "Western Australia": "WA",
    "South Australia": "SA",
    Tasmania: "TAS",
    "Australian Capital Territory": "ACT",
    "Northern Territory": "NT",
  };
  const insert = db.prepare("INSERT INTO person_party_branch (person_id, branch, basis) VALUES (?, ?, ?)");

  for (const p of people) {
    if (/independent/i.test(p.party) || /^(SPK|PRES)$/.test(p.party)) continue;
    let b = branch.get(p.id);
    let basis = "own-return";
    if (!b) {
      basis = "party-state";
      const state =
        p.house === "senate"
          ? (senateState[p.electorate] ?? p.electorate)
          : (repState.get(p.electorate) as { state: string } | undefined)?.state;
      // In Queensland the Liberals and Nationals are one party, the LNP.
      const short = state === "QLD" && /national|liberal/i.test(p.party) ? "LNP" : party(p.party).short;
      const counts = byPartyState.get(`${short}|${state}`);
      if (counts) b = [...counts.entries()].sort((x, y) => y[1] - x[1])[0][0];
    }
    if (b) insert.run(p.id, b, basis);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  ingestDonations(openWritableDb()).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
