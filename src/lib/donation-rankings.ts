/**
 * Rankings of who receives and who gives political donations, from the
 * donations declared in AEC annual returns (see scripts/ingest-donations.ts).
 */
import elections from "../../data/elections.json";
import { getDb, hasTable } from "./db";
import { donorKey, type ReceiptCategory, type RecipientType } from "./donations";

/** An organisation that lodges its own returns, so money it gives may have come from someone else. */
export type Entity = { type: Exclude<RecipientType, "member">; name: string; associated: string[] };

export type DonorRank = {
  key: string;
  name: string; // the spelling used for the most money
  value: number;
  gifts: number;
  recipients: { name: string; value: number }[]; // largest first
  entity: Entity | null;
  received: number; // declared donations this donor itself received that year, if it's also a recipient
  summary: DonorSummary | null;
};

/** A Wikipedia lead for a donor matched by hand (data/donor-wikipedia.json). CC BY-SA 4.0: always credit and link. */
export type DonorSummary = { title: string; description: string | null; extract: string; url: string };

function summaries(): Map<string, DonorSummary> {
  if (!hasTable("donor_summaries")) return new Map();
  const rows = getDb().prepare("SELECT donor_key, title, description, extract, url FROM donor_summaries").all() as (DonorSummary & {
    donor_key: string;
  })[];
  return new Map(rows.map(({ donor_key, ...s }) => [donor_key, s]));
}

export type RecipientRank = { name: string; type: RecipientType; value: number; donors: number; top: { name: string; value: number } };

/** Whether the rankings' tables have been loaded; see hasTable(). */
export const rankingsLoaded = () => hasTable("annual_donations") && hasTable("disclosure_entities");

/** Financial years with declared donations, latest first. Empty until the rankings are loaded. */
export function donationYears(): string[] {
  if (!rankingsLoaded()) return [];
  return (getDb().prepare("SELECT DISTINCT financial_year AS fy FROM annual_donations ORDER BY fy DESC").all() as { fy: string }[]).map(
    (r) => r.fy,
  );
}

export function yearTotals(fy: string) {
  return getDb()
    .prepare(
      `SELECT COALESCE(SUM(value), 0) AS value, COUNT(*) AS gifts, COUNT(DISTINCT donor_key) AS donors,
       COUNT(DISTINCT recipient) AS recipients FROM annual_donations WHERE financial_year = ?`,
    )
    .get(fy) as { value: number; gifts: number; donors: number; recipients: number };
}

function entities(): Map<string, Entity> {
  const rows = getDb().prepare("SELECT name_key, name, type, associated FROM disclosure_entities").all() as {
    name_key: string;
    name: string;
    type: Entity["type"];
    associated: string | null;
  }[];
  // An organisation can lodge more than one kind of return; associated entity is the most telling.
  const rank = { "associated-entity": 0, party: 1, campaigner: 2, "third-party": 3 };
  const by = new Map<string, Entity>();
  for (const r of rows) {
    const current = by.get(r.name_key);
    if (current && rank[current.type] <= rank[r.type]) continue;
    by.set(r.name_key, { type: r.type, name: r.name, associated: r.associated ? JSON.parse(r.associated) : [] });
  }
  return by;
}

/** Parties and associated entities: money from them is party money moving around, not a new donor. */
export const isPartyMoney = (e: Entity | null) => e?.type === "party" || e?.type === "associated-entity";

/**
 * Donors ranked by what recipients declared receiving from them in one year.
 * `excludePartyMoney` drops parties and their associated entities (see isPartyMoney).
 */
export function topDonors(fy: string, opts: { excludePartyMoney?: boolean; q?: string; limit?: number } = {}): DonorRank[] {
  const rows = getDb()
    .prepare(
      `SELECT donor_key, donor, recipient, SUM(value) AS value, COUNT(*) AS gifts FROM annual_donations
       WHERE financial_year = ? GROUP BY donor_key, donor, recipient`,
    )
    .all(fy) as { donor_key: string; donor: string; recipient: string; value: number; gifts: number }[];
  const ents = entities();
  const sums = summaries();
  const q = opts.q?.toLowerCase().trim();
  const received = new Map<string, number>();
  for (const r of getDb()
    .prepare("SELECT recipient, SUM(value) AS value FROM annual_donations WHERE financial_year = ? GROUP BY recipient")
    .all(fy) as { recipient: string; value: number }[]) {
    const k = donorKey(r.recipient);
    received.set(k, (received.get(k) ?? 0) + r.value);
  }

  const by = new Map<string, { value: number; gifts: number; names: Map<string, number>; recipients: Map<string, number> }>();
  for (const r of rows) {
    const d = by.get(r.donor_key) ?? { value: 0, gifts: 0, names: new Map(), recipients: new Map() };
    d.value += r.value;
    d.gifts += r.gifts;
    d.names.set(r.donor, (d.names.get(r.donor) ?? 0) + r.value);
    d.recipients.set(r.recipient, (d.recipients.get(r.recipient) ?? 0) + r.value);
    by.set(r.donor_key, d);
  }

  const out: DonorRank[] = [];
  for (const [key, d] of by) {
    const entity = ents.get(key) ?? null;
    if (opts.excludePartyMoney && isPartyMoney(entity)) continue;
    const names = [...d.names];
    if (q && !names.some(([n]) => n.toLowerCase().includes(q))) continue;
    out.push({
      key,
      name: names.sort((a, b) => b[1] - a[1])[0][0],
      value: d.value,
      gifts: d.gifts,
      recipients: [...d.recipients].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
      entity,
      received: received.get(key) ?? 0,
      summary: sums.get(key) ?? null,
    });
  }
  return out.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)).slice(0, opts.limit ?? 50);
}

/** Recipients ranked by declared donations in one year, optionally of one type. */
export function topRecipients(fy: string, opts: { type?: RecipientType; notType?: RecipientType; limit?: number } = {}): RecipientRank[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT recipient AS name, recipient_type AS type, SUM(value) AS value, COUNT(DISTINCT donor_key) AS donors
       FROM annual_donations WHERE financial_year = @fy AND (@type IS NULL OR recipient_type = @type)
         AND (@notType IS NULL OR recipient_type != @notType)
       GROUP BY recipient, recipient_type ORDER BY value DESC LIMIT @limit`,
    )
    .all({ fy, type: opts.type ?? null, notType: opts.notType ?? null, limit: opts.limit ?? 50 }) as Omit<RecipientRank, "top">[];
  const donors = db.prepare(
    `SELECT donor_key, donor, SUM(value) AS value FROM annual_donations WHERE financial_year = ? AND recipient = ?
     GROUP BY donor_key, donor`,
  );
  return rows.map((r) => {
    const top = byDonor(donors.all(fy, r.name) as DonorSpelling[])[0];
    return { ...r, top: { name: top.name, value: top.value } };
  });
}

/** Every declared donation from one donor (all spellings of its name), by year and recipient. */
export function donorHistory(key: string) {
  if (!rankingsLoaded()) return { rows: [], names: [], entity: null, summary: null };
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT financial_year, recipient, recipient_type, SUM(value) AS value, COUNT(*) AS gifts FROM annual_donations
       WHERE donor_key = ? GROUP BY financial_year, recipient ORDER BY financial_year DESC, value DESC`,
    )
    .all(key) as { financial_year: string; recipient: string; recipient_type: RecipientType; value: number; gifts: number }[];
  const names = (
    db
      .prepare("SELECT donor, SUM(value) AS value FROM annual_donations WHERE donor_key = ? GROUP BY donor ORDER BY value DESC")
      .all(key) as {
      donor: string;
    }[]
  ).map((r) => r.donor);
  return { rows, names, entity: entities().get(key) ?? null, summary: summaries().get(key) ?? null };
}

/** Every declared donation to one recipient, by year and donor. */
export function recipientHistory(name: string) {
  if (!rankingsLoaded()) return { type: null, years: [] };
  const raw = getDb()
    .prepare(
      `SELECT financial_year, donor_key, donor, recipient_type, SUM(value) AS value, COUNT(*) AS gifts
       FROM annual_donations WHERE recipient = ? GROUP BY financial_year, donor_key, donor`,
    )
    .all(name) as (DonorSpelling & { financial_year: string; recipient_type: RecipientType; gifts: number })[];
  const years = [...new Set(raw.map((r) => r.financial_year))].sort().reverse();
  const ents = entities();
  return {
    type: raw[0]?.recipient_type ?? null,
    years: years.map((fy) => {
      const inYear = raw.filter((r) => r.financial_year === fy);
      return { fy, donors: byDonor(inYear).map((d) => ({ ...d, entity: ents.get(d.key) ?? null })) };
    }),
  };
}

type DonorSpelling = { donor_key: string; donor: string; value: number; gifts?: number };

/** Combine spellings of each donor, named by the spelling used for the most money; largest first. */
function byDonor(rows: DonorSpelling[]) {
  const by = new Map<string, { key: string; name: string; best: number; value: number; gifts: number }>();
  for (const r of rows) {
    const d = by.get(r.donor_key) ?? { key: r.donor_key, name: r.donor, best: 0, value: 0, gifts: 0 };
    d.value += r.value;
    d.gifts += r.gifts ?? 0;
    if (r.value > d.best) ((d.best = r.value), (d.name = r.donor));
    by.set(r.donor_key, d);
  }
  return [...by.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)).map(({ best: _, ...d }) => d);
}

/** Candidates ranked by gifts declared on their election returns, at the latest election with returns. */
export function topCandidates(limit = 20) {
  const db = getDb();
  const event = db
    .prepare(
      `SELECT event FROM donation_returns WHERE event LIKE '%Federal Election%' GROUP BY event ORDER BY MAX(event_date) DESC LIMIT 1`,
    )
    .get() as { event: string } | undefined;
  if (!event) return null;
  const rows = db
    .prepare(
      `SELECT recipient, electorate, state, party, total_gifts AS value, donor_count, person_id FROM donation_returns
       WHERE event = ? AND total_gifts > 0 ORDER BY total_gifts DESC LIMIT ?`,
    )
    .all(event.event, limit) as {
    recipient: string;
    electorate: string | null;
    state: string | null;
    party: string | null;
    value: number;
    donor_count: number;
    person_id: number | null;
  }[];
  return { event: event.event, rows };
}

/** "climate 200" <-> "climate-200": donor keys are lowercase words, so slugs round-trip. */
export const donorSlug = (key: string) => key.replace(/ /g, "-");
export const keyFromSlug = (slug: string) => slug.replace(/-/g, " ");

// ---------- Dated gifts (donors' own returns) ----------

// Imported, not read from disk at runtime: only data/tracker.db is shipped with the server.
const ELECTIONS: { name: string; date: string }[] = elections;

/** Federal elections whose polling day falls in a financial year ("2024-25" runs 1 July 2024 to 30 June 2025). */
export function electionsInYear(fy: string) {
  const start = `${fy.slice(0, 4)}-07-01`;
  const end = `${Number(fy.slice(0, 4)) + 1}-06-30`;
  return ELECTIONS.filter((e) => e.date >= start && e.date <= end);
}

export const giftsLoaded = () => hasTable("donor_gifts");

/** Donor-reported gifts summed by month for one financial year, July first; months with none included. */
export function giftsByMonthOfYear(fy: string) {
  if (!giftsLoaded()) return [];
  const rows = getDb()
    .prepare(
      `SELECT substr(date, 1, 7) AS month, SUM(value) AS value, COUNT(*) AS gifts FROM donor_gifts
       WHERE financial_year = ? AND date IS NOT NULL GROUP BY month`,
    )
    .all(fy) as { month: string; value: number; gifts: number }[];
  const by = new Map(rows.map((r) => [r.month, r]));
  const y = Number(fy.slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${i < 6 ? y : y + 1}-${String(((i + 6) % 12) + 1).padStart(2, "0")}`;
    return by.get(month) ?? { month, value: 0, gifts: 0 };
  });
}

/** The largest donor-reported gifts in the days before a polling day. */
export function giftsBefore(date: string, days: number, limit = 15) {
  if (!giftsLoaded()) return [];
  const from = new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10);
  return getDb()
    .prepare(
      `SELECT donor, donor_key, recipient, date, value FROM donor_gifts WHERE date >= ? AND date < ?
       ORDER BY value DESC, date LIMIT ?`,
    )
    .all(from, date, limit) as { donor: string; donor_key: string; recipient: string; date: string; value: number }[];
}

/** Every dated gift a donor reported, newest first. */
export function donorGifts(key: string) {
  if (!giftsLoaded()) return [];
  return getDb()
    .prepare(
      "SELECT financial_year, donor, recipient, date, date_lodged, value FROM donor_gifts WHERE donor_key = ? ORDER BY date DESC, value DESC",
    )
    .all(key) as {
    financial_year: string;
    donor: string;
    recipient: string;
    date: string | null;
    date_lodged: string | null;
    value: number;
  }[];
}

// ---------- Income, spending and debts (annual return totals) ----------

export type Income = {
  name: string;
  type: string;
  total: number; // total receipts on the return
  payments: number;
  debts: number;
  categories: Record<ReceiptCategory, number>; // itemised receipts by source
  unitemised: number; // total receipts not itemised on the return (below threshold, or not broken down)
};

export const financesLoaded = () => hasTable("entity_finances") && hasTable("receipt_categories") && hasTable("entity_debts");

function incomeRows(where: string, params: unknown[]): Income[] {
  const db = getDb();
  const totals = db
    .prepare(`SELECT financial_year, name, type, total_receipts, total_payments, total_debts FROM entity_finances WHERE ${where}`)
    .all(...params) as {
    financial_year: string;
    name: string;
    type: string;
    total_receipts: number;
    total_payments: number;
    total_debts: number;
  }[];
  const cats = db.prepare("SELECT category, value FROM receipt_categories WHERE financial_year = ? AND recipient = ?");
  return totals.map((t) => {
    const categories: Record<ReceiptCategory, number> = { donation: 0, "public-funding": 0, other: 0 };
    for (const c of cats.all(t.financial_year, t.name) as { category: ReceiptCategory; value: number }[]) categories[c.category] = c.value;
    const itemised = categories.donation + categories["public-funding"] + categories.other;
    return {
      name: t.name,
      type: t.type,
      total: t.total_receipts,
      payments: t.total_payments,
      debts: t.total_debts,
      categories,
      unitemised: Math.max(t.total_receipts - itemised, 0),
    };
  });
}

/** Party branches ranked by total receipts in one year. */
export function partyIncome(fy: string, limit = 12): Income[] {
  if (!financesLoaded()) return [];
  return incomeRows("financial_year = ? AND type = 'party'", [fy])
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

/** One organisation's income, spending and largest creditors in one year, if it lodged a return. */
export function entityFinances(name: string, fy: string) {
  if (!financesLoaded()) return null;
  const income = incomeRows("financial_year = ? AND name = ?", [fy, name])[0];
  if (!income) return null;
  const creditors = getDb()
    .prepare(
      `SELECT creditor, SUM(amount) AS amount, MAX(institution) AS institution FROM entity_debts
       WHERE name = ? AND financial_year = ? GROUP BY creditor ORDER BY amount DESC LIMIT 8`,
    )
    .all(name, fy) as { creditor: string; amount: number; institution: string | null }[];
  return { income, creditors };
}
