/**
 * Loads parliamentarians' work expenses from the Independent Parliamentary
 * Expenses Authority's quarterly extracts on data.gov.au
 * (https://data.gov.au/data/organization/ipea, CC BY), the same records behind
 * https://www.ipea.gov.au/reporting/expenditure.
 *
 *   npm run ingest:expenses
 *
 * Run after `npm run ingest`, so offices can be matched to people. Each quarter
 * is summed by office, category and subcategory; the sums are cached in
 * data/cache/ipea/ and only refetched when the resource changes, because each
 * quarter's file is 10-15 MB. Quarters before FIRST_PERIOD use an older layout
 * and aren't loaded.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb, setMeta } from "../src/lib/db";
import { csvRecords } from "../src/lib/csv";
import { FIRST_PERIOD, aggregate, claimantKey, matchClaimant, type Claimant, type MatchPerson, type Total } from "../src/lib/expenses";

const CKAN = "https://data.gov.au/data/api/3/action/package_search";
const CACHE_DIR = path.resolve("data/cache/ipea");
const HEADERS = { "User-Agent": "political-tracker" };

type Resource = { id: string; name: string; url: string; last_modified?: string | null; created?: string };
type Package = { name: string; title: string; resources: Resource[] };
type Quarter = { period: string; start: string; end: string; dataset_url: string; expenses: Resource; repayments?: Resource };
type Cached = { version: string; claimants: Claimant[]; totals: Total[] };

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "Current and Former Parliamentarians' Expenditure 1 July to 30 September 2026" → the quarter it covers. */
export function quarterFromTitle(title: string): { period: string; start: string; end: string } | null {
  const m = /(\d{1,2}) (\w+) to (\d{1,2}) (\w+) (\d{4})\s*$/i.exec(title.trim());
  if (!m) return null;
  const endMonth = MONTHS.indexOf(m[4].toLowerCase()) + 1;
  if (!endMonth || endMonth % 3 !== 0) return null;
  const q = endMonth / 3;
  const year = m[5];
  const pad = (n: number) => String(n).padStart(2, "0");
  return { period: `${year}Q0${q}`, start: `${year}-${pad(endMonth - 2)}-01`, end: `${year}-${pad(endMonth)}-${pad(Number(m[3]))}` };
}

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return (await res.json()) as T;
}

async function listQuarters(): Promise<Quarter[]> {
  const found = await json<{ result: { count: number; results: Package[] } }>(`${CKAN}?fq=organization:ipea&rows=1000`);
  if (found.result.count > found.result.results.length) throw new Error("IPEA: more datasets than one page of results");
  const quarters = new Map<string, Quarter>();
  for (const p of found.result.results) {
    const q = quarterFromTitle(p.title);
    if (!q || q.period < FIRST_PERIOD) continue;
    const pick = (word: string) => p.resources.find((r) => r.name.toLowerCase().includes(word));
    const expenses = pick("expenses");
    if (!expenses) throw new Error(`IPEA: no expenses file in "${p.title}"`);
    if (quarters.has(q.period)) throw new Error(`IPEA: two datasets for ${q.period}`);
    quarters.set(q.period, { ...q, dataset_url: `https://data.gov.au/data/dataset/${p.name}`, expenses, repayments: pick("repayment") });
  }
  return [...quarters.values()].sort((a, b) => a.period.localeCompare(b.period));
}

/** One file's sums, from the cache when the resource hasn't changed. */
async function load(r: Resource, period: string): Promise<Cached> {
  const version = `${r.url}|${r.last_modified ?? r.created ?? ""}`;
  const file = path.join(CACHE_DIR, `${r.id}.json`);
  if (fs.existsSync(file)) {
    const cached = JSON.parse(fs.readFileSync(file, "utf8")) as Cached;
    if (cached.version === version) return cached;
  }
  const res = await fetch(r.url, { headers: HEADERS });
  if (!res.ok) throw new Error(`GET ${r.url} failed: ${res.status}`);
  const { claimants, totals } = aggregate(csvRecords(await res.text()));
  const other = totals.find((t) => t.period !== period);
  if (other) throw new Error(`IPEA: ${r.url} is listed as ${period} but has rows for ${other.period}`);
  const out: Cached = { version, claimants: [...claimants.values()], totals };
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

export async function ingestExpenses(db: Database.Database) {
  setMeta(db, "expenses_attempted_at", new Date().toISOString());
  const quarters = await listQuarters();
  if (!quarters.length) throw new Error("IPEA: no quarters found on data.gov.au");

  const claimants = new Map<string, Claimant>();
  const totals: Total[] = [];
  const repayments: Total[] = [];
  for (const q of quarters) {
    const e = await load(q.expenses, q.period);
    const r = q.repayments ? await load(q.repayments, q.period) : { claimants: [], totals: [] };
    // Quarters are oldest first, so each office keeps its latest details.
    for (const c of [...e.claimants, ...r.claimants]) claimants.set(claimantKey(c), c);
    totals.push(...e.totals);
    repayments.push(...r.totals);
  }

  const people = db.prepare("SELECT id, first_name, last_name, electorate, house FROM people").all() as MatchPerson[];
  const ids = new Map<string, number>();
  const unmatched: string[] = [];
  let matched = 0;

  db.transaction(() => {
    db.exec("DELETE FROM expense_repayments; DELETE FROM expense_totals; DELETE FROM expense_claimants; DELETE FROM expense_periods;");
    const insertPeriod = db.prepare("INSERT INTO expense_periods (period, start_date, end_date, dataset_url) VALUES (?, ?, ?, ?)");
    for (const q of quarters) insertPeriod.run(q.period, q.start, q.end, q.dataset_url);
    const insertClaimant = db.prepare(
      "INSERT INTO expense_claimants (key, office_code, full_name, role, electorate, state, party, person_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const [key, c] of claimants) {
      const person = matchClaimant(c, people);
      if (person !== null) matched++;
      else if (c.role === "Parliamentarian") unmatched.push(`${c.full_name} (${c.office_code})`);
      ids.set(key, Number(insertClaimant.run(key, c.office_code, c.full_name, c.role, c.electorate || null, c.state || null, c.party || null, person).lastInsertRowid));
    }
    const insertTotal = db.prepare("INSERT INTO expense_totals (claimant_id, period, category, subcategory, amount, items) VALUES (?, ?, ?, ?, ?, ?)");
    for (const t of totals) insertTotal.run(ids.get(t.claimant), t.period, t.category, t.subcategory, t.amount, t.items);
    // Repayments are shown as one sum per quarter.
    const repaid = new Map<string, { claimant: string; period: string; amount: number; items: number }>();
    for (const t of repayments) {
      const k = `${t.claimant}\u0000${t.period}`;
      const prev = repaid.get(k) ?? { claimant: t.claimant, period: t.period, amount: 0, items: 0 };
      prev.amount += t.amount;
      prev.items += t.items;
      repaid.set(k, prev);
    }
    const insertRepaid = db.prepare("INSERT INTO expense_repayments (claimant_id, period, amount, items) VALUES (?, ?, ?, ?)");
    for (const r of repaid.values()) insertRepaid.run(ids.get(r.claimant), r.period, Math.round(r.amount * 100) / 100, r.items);
  })();

  const latest = quarters.at(-1)!.period;
  setMeta(db, "expenses_latest_period", latest);
  setMeta(db, "expenses_updated_at", new Date().toISOString());
  const total = totals.reduce((s, t) => s + t.amount, 0);
  console.log(
    `Expenses: ${quarters.length} quarters (${quarters[0].period}–${latest}), ${claimants.size} offices (${matched} matched to members), $${Math.round(total).toLocaleString()} claimed`,
  );
  if (unmatched.length) console.log(`  parliamentarians not matched to a member: ${unmatched.join("; ")}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  ingestExpenses(openWritableDb()).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
