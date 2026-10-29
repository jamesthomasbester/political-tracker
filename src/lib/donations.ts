/**
 * Pure logic for the Donations tab, kept separate from data access so the
 * distinctions it draws can be tested: no return vs nil return vs a return
 * reporting $0, and which recipient's figures are on screen.
 */

export type Gift = { donor: string; date: string | null; value: number };

export type ReturnSummary = { nil_return: number; total_gifts: number; donor_count: number };

/**
 * - missing: no return was found for this person in the loaded data. Not the same as $0.
 * - nil: the candidate lodged a nil return (declared no gifts).
 * - zero: a return was lodged and reports $0 in gifts, without being marked nil.
 * - gifts: a return reporting gifts; `unnamed` is the total not itemised by donor.
 */
export type ReturnState =
  | { kind: "missing" }
  | { kind: "nil" }
  | { kind: "zero" }
  | { kind: "gifts"; total: number; named: number; unnamed: number; donorCount: number; inconsistent: boolean };

export function returnState(ret: ReturnSummary | undefined, gifts: Gift[]): ReturnState {
  if (!ret) return { kind: "missing" };
  if (ret.nil_return) return { kind: "nil" };
  if (ret.total_gifts <= 0) return { kind: "zero" };
  const named = gifts.reduce((s, g) => s + g.value, 0);
  // Some returns itemise more than their own reported total; both are shown as published, never adjusted.
  return {
    kind: "gifts",
    total: ret.total_gifts,
    named,
    unnamed: Math.max(ret.total_gifts - named, 0),
    donorCount: ret.donor_count,
    inconsistent: named > ret.total_gifts + 0.5,
  };
}

export type Recipient = "candidate" | "member" | "party";

/**
 * The recipient whose figures are shown. A requested recipient that doesn't
 * exist for this person falls back to the candidate view, and the page says so
 * (`fellBack`), so a URL never silently shows different figures than it names.
 */
export function resolveRecipient(
  requested: string | undefined,
  available: { member: boolean; party: boolean },
): { recipient: Recipient; fellBack: boolean } {
  if (requested === "party") return available.party ? { recipient: "party", fellBack: false } : { recipient: "candidate", fellBack: true };
  if (requested === "member") return available.member ? { recipient: "member", fellBack: false } : { recipient: "candidate", fellBack: true };
  return { recipient: "candidate", fellBack: requested !== undefined && requested !== "candidate" };
}

export type DonorTotal = { donor: string; value: number; gifts: number; first: string | null };

/** Combine gifts by donor (case and spacing differences in names are treated as the same donor). */
export function donorTotals(gifts: Gift[]): DonorTotal[] {
  const by = new Map<string, DonorTotal>();
  for (const g of gifts) {
    const key = g.donor.toLowerCase().replace(/\s+/g, " ").trim();
    const row = by.get(key) ?? { donor: g.donor, value: 0, gifts: 0, first: g.date };
    row.value += g.value;
    row.gifts++;
    if (g.date && (!row.first || g.date < row.first)) row.first = g.date;
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) => b.value - a.value || a.donor.localeCompare(b.donor));
}

export function giftsByMonth(gifts: Gift[]) {
  const by = new Map<string, { month: string; value: number; gifts: number }>();
  for (const g of gifts) {
    if (!g.date) continue;
    const month = g.date.slice(0, 7);
    const row = by.get(month) ?? { month, value: 0, gifts: 0 };
    row.value += g.value;
    row.gifts++;
    by.set(month, row);
  }
  return [...by.values()].sort((a, b) => a.month.localeCompare(b.month));
}
