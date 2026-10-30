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

const COMPANY_SUFFIX = /(\s+(pty|proprietary|ltd|limited|inc|incorporated|co|company|corporation|corp|the))+$/;

/**
 * Groups spellings of one donor across returns: "Climate 200 Pty Ltd", "CLIMATE 200 PTY LTD" and
 * "Climate 200" share a key. Only case, punctuation, "&"/"and", a leading or trailing "The", company
 * suffixes and a trailing "- Donation" are ignored; nothing fuzzier, so different donors never merge.
 * Expects HTML entities already decoded.
 */
export function donorKey(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s*-\s*donations?$/, "")
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the\s+/, "")
    .replace(COMPANY_SUFFIX, "")
    .trim();
}

/** AEC return types, as stored in annual_donations.recipient_type. */
export const RECIPIENT_TYPES = {
  party: "Party",
  "associated-entity": "Associated entity",
  "third-party": "Third-party campaigner",
  campaigner: "Political campaigner",
  member: "MP",
} as const;
export type RecipientType = keyof typeof RECIPIENT_TYPES;

export function recipientType(aecReturnType: string): RecipientType | null {
  if (aecReturnType === "Political Party Return") return "party";
  if (aecReturnType === "Associated Entity Return") return "associated-entity";
  if (aecReturnType === "Significant Third Party Return" || aecReturnType === "Third Party Return") return "third-party";
  if (aecReturnType === "Political Campaigner Return") return "campaigner";
  if (/^Member of|Senator/i.test(aecReturnType)) return "member";
  return null;
}

/** "2024-25" -> "2024–25" */
export const fyLabel = (fy: string) => fy.replace("-", "–");

/** How a donor that lodges its own returns is described, from the AEC's register of returns. */
export function entityLabel(e: { type: "party" | "associated-entity" | "third-party" | "campaigner"; associated: string[] }): string {
  if (e.type === "associated-entity")
    return e.associated.length ? `Associated entity of ${e.associated.join(", ")}` : "Associated entity of a party";
  if (e.type === "party") return "Registered party";
  // "Third party" is AEC jargon for anyone who spends on election campaigning, company or campaign group alike.
  return e.type === "campaigner"
    ? "Also lodges returns as a political campaigner (spends on election campaigning)"
    : "Also lodges returns as a third-party campaigner (spends on election campaigning)";
}

/** Abbreviations whose full stop doesn't end a sentence ("Pty. Ltd.", "U.S."). */
const NOT_SENTENCE_END = /(?:\b(?:Pty|Ltd|Co|Inc|Corp|St|Dr|Mr|Mrs|Ms|Mt|No|Jr|Sr|vs|etc|e\.g|i\.e)|\b[A-Z])\.$/;

/** The first sentence of a Wikipedia lead, for a one-line summary under a donor's name. */
export function firstSentence(text: string): string {
  const re = /[.!?](?=\s+[A-Z"“(])/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const upTo = text.slice(0, m.index + 1);
    if (!NOT_SENTENCE_END.test(upTo)) return upTo;
  }
  return text;
}

/** Electoral commissions, federal and state, however a return spells them. */
const ELECTORAL_COMMISSION =
  /electoral commission|electoral comm\b|^\s*(the\s+)?(aec|vec|waec|ecq|nswec|ecsa|tec)\b|\[ecq\]|state electoral office|election funding authority/i;

export type ReceiptCategory = "donation" | "public-funding" | "other";

/**
 * Where an itemised receipt came from. Parties mostly record election funding as
 * "Other Receipt" from an electoral commission, not as "Public Funding", so the payer counts too.
 */
export function receiptCategory(receiptType: string, from: string): ReceiptCategory {
  if (receiptType === "Donation Received") return "donation";
  if (receiptType === "Public Funding" || ELECTORAL_COMMISSION.test(from)) return "public-funding";
  return "other";
}

export const RECEIPT_CATEGORIES: Record<ReceiptCategory | "unitemised", { label: string; color: string }> = {
  donation: { label: "Declared donations", color: "var(--income-donations)" },
  "public-funding": { label: "Public funding (electoral commissions)", color: "var(--income-public)" },
  other: { label: "Other itemised receipts", color: "var(--income-other)" },
  unitemised: { label: "Not itemised", color: "var(--income-unitemised)" },
};
