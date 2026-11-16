import "server-only";
import { getDb, hasTable } from "./db";
import { median, type ExpenseRow } from "./expenses";

export type ExpensePeriod = { period: string; start_date: string; end_date: string; dataset_url: string };

export type MemberExpenses = {
  periods: ExpensePeriod[];
  /** Claims as a parliamentarian. */
  rows: ExpenseRow[];
  repayments: { period: string; amount: number; items: number }[];
  /** Records under other roles, such as former Prime Minister, totalled over every loaded quarter. */
  otherRoles: { role: string; full_name: string; amount: number; first: string; last: string }[];
  /** First name and surname as IPEA publishes them, for searching its site. */
  ipeaSearch: string | null;
};

const ROLE = "Parliamentarian";

/** A member's expense records, or null before the expenses tables are published. */
export function getMemberExpenses(personId: number): MemberExpenses | null {
  if (!hasTable("expense_totals")) return null;
  const db = getDb();
  const periods = db.prepare("SELECT period, start_date, end_date, dataset_url FROM expense_periods ORDER BY period").all() as ExpensePeriod[];
  const rows = db
    .prepare(
      `SELECT t.period, t.category, t.subcategory, SUM(t.amount) AS amount, SUM(t.items) AS items
       FROM expense_totals t JOIN expense_claimants c ON c.id = t.claimant_id
       WHERE c.person_id = ? AND c.role = ?
       GROUP BY t.period, t.category, t.subcategory`,
    )
    .all(personId, ROLE) as ExpenseRow[];
  const repayments = db
    .prepare(
      `SELECT r.period, SUM(r.amount) AS amount, SUM(r.items) AS items
       FROM expense_repayments r JOIN expense_claimants c ON c.id = r.claimant_id
       WHERE c.person_id = ? GROUP BY r.period ORDER BY r.period`,
    )
    .all(personId) as MemberExpenses["repayments"];
  const otherRoles = db
    .prepare(
      `SELECT c.role, MAX(c.full_name) AS full_name, SUM(t.amount) AS amount, MIN(t.period) AS first, MAX(t.period) AS last
       FROM expense_totals t JOIN expense_claimants c ON c.id = t.claimant_id
       WHERE c.person_id = ? AND c.role <> ? GROUP BY c.role ORDER BY amount DESC`,
    )
    .all(personId, ROLE) as MemberExpenses["otherRoles"];
  const named = db
    .prepare(
      `SELECT c.key FROM expense_claimants c JOIN expense_totals t ON t.claimant_id = c.id
       WHERE c.person_id = ? AND c.role = ? ORDER BY t.period DESC LIMIT 1`,
    )
    .get(personId, ROLE) as { key: string } | undefined;
  // The key is "office code|SURNAME|First name|role".
  const [, surname, first] = named?.key.split("|") ?? [];
  const ipeaSearch = named ? `${first} ${surname.charAt(0)}${surname.slice(1).toLowerCase()}` : null;
  return { periods, rows, repayments, otherRoles, ipeaSearch };
}

/**
 * The median claimed by current members of a chamber over some quarters, counting
 * only those with claims in every one of them, so part-period members don't pull it down.
 */
export function chamberMedian(house: string, periods: string[]): { median: number | null; members: number } {
  if (!periods.length || !hasTable("expense_totals")) return { median: null, members: 0 };
  const totals = getDb()
    .prepare(
      `SELECT SUM(t.amount) AS total FROM expense_totals t
       JOIN expense_claimants c ON c.id = t.claimant_id JOIN people p ON p.id = c.person_id
       WHERE c.role = ? AND p.house = ? AND p.votes_possible IS NOT NULL
         AND t.period IN (${periods.map(() => "?").join(", ")})
       GROUP BY c.person_id HAVING COUNT(DISTINCT t.period) = ?`,
    )
    .all(ROLE, house, ...periods, periods.length) as { total: number }[];
  return { median: median(totals.map((t) => t.total)), members: totals.length };
}
