/**
 * Parliamentarians' work expenses, as published each quarter by the Independent
 * Parliamentary Expenses Authority (IPEA) on data.gov.au. Pure helpers shared by
 * the ingest (scripts/ingest-expenses.ts) and the member pages.
 */
import { firstNameForms } from "./names";

/** Quarters before this used an older layout (no office code or electorate, different categories). */
export const FIRST_PERIOD = "2022Q03";

/** Columns the current layout must have; anything else means the format changed. */
const REQUIRED = ["ReportingPeriodId", "OfficeCode", "StateOrTerritory", "Electorate", "FullNameWithTitle", "Party", "Surname", "FirstName", "Role", "HighLevelCategory", "MajorSubCategory", "Amount"];

/** One person's office in IPEA's records. An office code can be reused, so the name is part of the key. */
export type Claimant = {
  office_code: string;
  surname: string;
  first_name: string;
  role: string;
  full_name: string;
  electorate: string;
  state: string;
  party: string;
};

export type Total = { claimant: string; period: string; category: string; subcategory: string; amount: number; items: number };

export const claimantKey = (c: Pick<Claimant, "office_code" | "surname" | "first_name" | "role">) =>
  [c.office_code, c.surname.toUpperCase(), c.first_name, c.role].join("|");

/**
 * Sums an extract's rows by claimant, quarter, category and subcategory. Works for
 * both the expenses and the repayments files (which share the layout).
 */
export function aggregate(records: Record<string, string>[]): { claimants: Map<string, Claimant>; totals: Total[] } {
  const claimants = new Map<string, Claimant>();
  const totals = new Map<string, Total>();
  if (records.length) {
    const missing = REQUIRED.filter((c) => !(c in records[0]));
    if (missing.length) throw new Error(`IPEA extract: unexpected columns (missing ${missing.join(", ")})`);
  }
  for (const r of records) {
    const amount = Number(r.Amount);
    if (!Number.isFinite(amount)) throw new Error(`IPEA extract: amount "${r.Amount}" in row ${r.UniqueId ?? "?"} is not a number`);
    const c: Claimant = {
      office_code: r.OfficeCode.trim(),
      surname: r.Surname.trim().toUpperCase(),
      first_name: r.FirstName.trim(),
      role: r.Role.trim(),
      full_name: r.FullNameWithTitle.trim(),
      electorate: r.Electorate.trim(),
      state: r.StateOrTerritory.trim(),
      party: r.Party.trim(),
    };
    const key = claimantKey(c);
    // Later rows win, so the details are the latest within the file; a blank detail doesn't erase a known one.
    const known = claimants.get(key);
    claimants.set(key, known ? { ...c, electorate: c.electorate || known.electorate, state: c.state || known.state, party: c.party || known.party } : c);
    const t = { claimant: key, period: r.ReportingPeriodId.trim(), category: r.HighLevelCategory.trim(), subcategory: r.MajorSubCategory.trim() };
    const tk = [t.claimant, t.period, t.category, t.subcategory].join("\u0000");
    const prev = totals.get(tk) ?? { ...t, amount: 0, items: 0 };
    prev.amount += amount;
    prev.items += 1;
    totals.set(tk, prev);
  }
  for (const t of totals.values()) t.amount = Math.round(t.amount * 100) / 100;
  return { claimants, totals: [...totals.values()] };
}

export type MatchPerson = { id: number; first_name: string; last_name: string; electorate: string; house: string };

const STATES: Record<string, string> = {
  NSW: "New South Wales", VIC: "Victoria", QLD: "Queensland", WA: "Western Australia",
  SA: "South Australia", TAS: "Tasmania", ACT: "Australian Capital Territory", NT: "Northern Territory",
};
const plain = (s: string) => s.normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase();

/**
 * The They Vote For You person an IPEA office belongs to, or null when it can't be
 * told apart. Never guesses: a match needs the surname and a first name (or known
 * short form), narrowed by electorate or state when the name alone isn't unique.
 */
export function matchClaimant(c: Claimant, people: MatchPerson[]): number | null {
  const surname = plain(c.surname);
  const first = c.first_name.split(/\s+/)[0] ?? "";
  const sameSurname = people.filter((p) => plain(p.last_name) === surname);
  const sameName = sameSurname.filter((p) => {
    const theirs = p.first_name.split(/\s+/)[0];
    return firstNameForms(first).includes(theirs.toLowerCase()) || firstNameForms(theirs).includes(first.toLowerCase());
  });
  // Senators' "electorate" is their state, written either way ("NSW", "Victoria").
  const inSeat = (p: MatchPerson) =>
    c.electorate ? p.electorate.toLowerCase() === c.electorate.toLowerCase() : p.house === "senate" && (p.electorate === c.state || p.electorate === STATES[c.state]);
  const narrowed = sameName.filter(inSeat);
  if (narrowed.length === 1) return narrowed[0].id;
  if (sameName.length === 1) return sameName[0].id;
  // A first name that differs from TVFY's ("Dan" vs "Daniel" not in the table): the surname and seat together are enough.
  if (!sameName.length && c.electorate) {
    const seat = sameSurname.filter((p) => p.house === "representatives" && inSeat(p));
    if (seat.length === 1) return seat[0].id;
  }
  return null;
}

// ---------- Periods ----------

const QUARTER_MONTHS = ["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"];

const parsePeriod = (p: string) => {
  const m = /^(\d{4})Q0?([1-4])$/.exec(p);
  if (!m) throw new Error(`Not a reporting period: ${p}`);
  return { year: Number(m[1]), q: Number(m[2]) };
};

/** "2026Q03" → "Jul–Sep 2026". */
export function periodLabel(p: string): string {
  const { year, q } = parsePeriod(p);
  return `${QUARTER_MONTHS[q - 1]} ${year}`;
}

/** The Australian financial year a quarter falls in: "2026Q03" → "2026–27", "2026Q02" → "2025–26". */
export function financialYear(p: string): string {
  const { year, q } = parsePeriod(p);
  const start = q >= 3 ? year : year - 1;
  return `${start}–${String(start + 1).slice(2)}`;
}

export type PeriodOption = { key: string; label: string; periods: string[]; partial: boolean };

/**
 * The ways a member's spending can be viewed: the latest four quarters, then each
 * financial year, newest first. A year with fewer than four quarters is marked partial.
 */
export function periodOptions(available: string[]): PeriodOption[] {
  const sorted = [...new Set(available)].sort();
  if (!sorted.length) return [];
  const recent = sorted.slice(-4);
  const years = new Map<string, string[]>();
  for (const p of sorted) years.set(financialYear(p), [...(years.get(financialYear(p)) ?? []), p]);
  return [
    { key: "recent", label: `Latest 4 quarters`, periods: recent, partial: recent.length < 4 },
    ...[...years].reverse().map(([fy, periods]) => ({ key: fy, label: periods.length < 4 ? `${fy} (${spanLabel(periods)})` : fy, periods, partial: periods.length < 4 })),
  ];
}

/** "Oct 2025 – Sep 2026" for several quarters, or one quarter's label. */
export function spanLabel(periods: string[]): string {
  const s = [...periods].sort();
  if (s.length <= 1) return s.length ? periodLabel(s[0]) : "";
  const first = parsePeriod(s[0]);
  const last = parsePeriod(s.at(-1)!);
  const [from] = QUARTER_MONTHS[first.q - 1].split("–");
  const [, to] = QUARTER_MONTHS[last.q - 1].split("–");
  return `${from} ${first.year} – ${to} ${last.year}`;
}

// ---------- Summaries for a member page ----------

export type ExpenseRow = { period: string; category: string; subcategory: string; amount: number; items: number };

export type CategorySummary = { category: string; amount: number; items: number; subcategories: { subcategory: string; amount: number; items: number }[] };

/** Totals by category (largest first), each with its subcategories (largest first). */
export function byCategory(rows: ExpenseRow[]): CategorySummary[] {
  const cats = new Map<string, CategorySummary>();
  for (const r of rows) {
    const c = cats.get(r.category) ?? { category: r.category, amount: 0, items: 0, subcategories: [] };
    c.amount += r.amount;
    c.items += r.items;
    const sub = r.subcategory || r.category;
    const s = c.subcategories.find((x) => x.subcategory === sub);
    if (s) (s.amount += r.amount), (s.items += r.items);
    else c.subcategories.push({ subcategory: sub, amount: r.amount, items: r.items });
    cats.set(r.category, c);
  }
  const out = [...cats.values()].sort((a, b) => b.amount - a.amount);
  for (const c of out) c.subcategories.sort((a, b) => b.amount - a.amount);
  return out;
}

/** Total per quarter, oldest first, with quarters that had nothing shown as 0 between the first and last. */
export function byQuarter(rows: ExpenseRow[], periods: string[]): { period: string; amount: number }[] {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.period, (sums.get(r.period) ?? 0) + r.amount);
  return [...periods].sort().map((period) => ({ period, amount: sums.get(period) ?? 0 }));
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Plain-language notes on IPEA's categories, from the subcategories each holds.
 * Shown beside the category names IPEA uses, which are kept as published.
 */
export const CATEGORY_NOTES: Record<string, string> = {
  "Office Facilities": "Electorate or state office premises, such as rent, fit-out and maintenance.",
  "Office Administration": "Printing and communications, office consumables and services, publications and phone services.",
  "Employee Travel": "Travel by the member's staff.",
  "Travel Allowance": "A set nightly allowance for overnight stays away from home on parliamentary business.",
  "Scheduled Commercial Transport": "Fares on regular commercial flights, trains and buses.",
  "Unscheduled Commercial Transport": "Charter flights and other transport hired for a trip.",
  "Other Car Costs": "COMCAR, a private-plated vehicle, parking and car allowances.",
  "Telecommunications": "Phone and internet usage, including at home for official use.",
  "International Travel": "Overseas travel, such as parliamentary delegations and ministerial visits.",
  "Family or Nominee Travel": "Travel by family members or a nominee, within the limits set by the rules.",
};
