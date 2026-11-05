type Party = { short: string; color: "labor" | "liberal" | "greens" | "nationals" | "onenation" | "socialists" | "independent" | "other" };

/** Map TVFY party names to a short label and a colour token. Order matters: most specific first. */
const PARTIES: [RegExp, Party][] = [
  [/labor/i, { short: "Labor", color: "labor" }],
  [/liberal national|^LNP$/i, { short: "LNP", color: "liberal" }],
  [/country liberal|\bCLP\b/i, { short: "CLP", color: "liberal" }],
  // Not the Liberal Party: the Liberal Democrats renamed themselves the Libertarian Party in 2023.
  [/liberal democrat/i, { short: "Liberal Democrats", color: "other" }],
  [/libertarian/i, { short: "Libertarian", color: "other" }],
  [/liberal/i, { short: "Liberal", color: "liberal" }],
  [/national/i, { short: "Nationals", color: "nationals" }],
  [/green/i, { short: "Greens", color: "greens" }],
  [/one nation/i, { short: "One Nation", color: "onenation" }],
  [/victorian socialists/i, { short: "Victorian Socialists", color: "socialists" }],
  [/katter/i, { short: "Katter's Australian", color: "other" }],
  [/independent/i, { short: "Independent", color: "independent" }],
  // Presiding officers are listed by office rather than party.
  [/^SPK$/, { short: "Speaker", color: "other" }],
  [/^PRES$/, { short: "Senate President", color: "other" }],
  [/^DPRES$/, { short: "Deputy Senate President", color: "other" }],
];

/** Full party name for display; presiding officers' codes become their office. */
export function partyName(name: string): string {
  return /^(SPK|PRES|DPRES)$/.test(name) ? party(name).short : name;
}

export function party(name: string): Party {
  for (const [re, p] of PARTIES) if (re.test(name)) return p;
  return { short: name.replace(/^Australian /, "").replace(/ Party$/, ""), color: "other" };
}

/**
 * Plain-English band for a policy agreement score, matching the wording
 * They Vote For You uses so the two sites read consistently.
 */
export function agreementLabel(agreement: number | null, voted: boolean): string {
  if (!voted || agreement === null) return "Has never voted on";
  if (agreement >= 95) return "Voted consistently for";
  if (agreement >= 85) return "Voted almost always for";
  if (agreement >= 60) return "Voted generally for";
  if (agreement > 40) return "Voted a mixture of for and against";
  if (agreement > 15) return "Voted generally against";
  if (agreement > 5) return "Voted almost always against";
  return "Voted consistently against";
}

export function pct(n: number | null | undefined, digits = 0): string {
  return n === null || n === undefined || Number.isNaN(n) ? "—" : `${n.toFixed(digits)}%`;
}

export function formatDate(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

export function houseLabel(house: string): string {
  return house === "senate" ? "Senate" : "House of Representatives";
}

/** TVFY policy names are lowercase sentence fragments ("same-sex marriage equality"). */
export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Register of interests categories, in the order of the official form. */
export const INTEREST_CATEGORIES: Record<string, { label: string; hint: string }> = {
  shareholdings: { label: "Shareholdings", hint: "Shares in public and private companies" },
  trusts: { label: "Trusts", hint: "Family and business trusts they benefit from or control" },
  "real-estate": { label: "Real estate", hint: "Homes, investment properties and land" },
  directorships: { label: "Company directorships", hint: "Companies they are a director of" },
  partnerships: { label: "Partnerships", hint: "Business partnerships" },
  liabilities: { label: "Liabilities", hint: "Mortgages, loans and other debts" },
  investments: { label: "Bonds and investments", hint: "Bonds, debentures and other investments" },
  accounts: { label: "Bank accounts", hint: "Savings and investment accounts" },
  "other-assets": { label: "Other assets", hint: "Superannuation, vehicles, collections and other assets over $7,500" },
  "other-income": { label: "Other income", hint: "Income from sources other than their parliamentary salary" },
  gifts: { label: "Gifts", hint: "Gifts over the declarable value, including airline lounge memberships" },
  "travel-hospitality": { label: "Sponsored travel and hospitality", hint: "Flights, accommodation and hospitality paid for by others" },
  memberships: { label: "Memberships", hint: "Organisations where membership could be seen as a conflict" },
  "other-interests": { label: "Other interests", hint: "Anything else that could be seen as a conflict of interest" },
};

export function categoryLabel(category: string | null): string {
  return (category && INTEREST_CATEGORIES[category]?.label) ?? "Uncategorised";
}

export function holderLabel(holder: string): string | null {
  return { self: "Self", spouse: "Spouse or partner", dependent: "Dependent child" }[holder] ?? null;
}

/** URL slug for a party, shared by every TVFY/AEC spelling of its name ("Labor", "Australian Labor Party"). */
export function partySlug(name: string): string {
  return party(name)
    .short.toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Independents and presiding officers have no party record to show. */
export function hasPartyRecord(name: string): boolean {
  return !/independent/i.test(name) && !/^(SPK|PRES|DPRES)$/.test(name);
}

/**
 * TVFY division names look like "Bills — Online Safety Bill 2026; Third Reading".
 * Split into a readable title and the procedural stage.
 */
export function splitDivisionName(name: string): { title: string; stage: string | null } {
  const withoutKind = name.replace(/^(Bills|Motions|Business|Documents|Committees|Matters of Public Importance)\s*[—–-]\s*/i, "");
  const i = withoutKind.lastIndexOf(";");
  if (i !== -1) return { title: withoutKind.slice(0, i).trim(), stage: withoutKind.slice(i + 1).trim() };
  // Older titles separate the bill or motion name from the stage with " - ".
  const parts = withoutKind.split(" - ");
  if (parts.length > 1) return { title: parts[0].trim(), stage: parts.slice(1).join(" - ").trim() };
  return { title: withoutKind, stage: null };
}

export function shortDate(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-AU", { day: "2-digit", month: "short" });
}

/** "$84,000"; with `compact`, "$1.8M" from a million up. */
export function money(n: number, compact = false): string {
  if (compact && Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  return n.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
}

const ABBREVIATIONS: Record<string, string> = {
  Labor: "ALP", Liberal: "LIB", LNP: "LNP", CLP: "CLP", Nationals: "NAT", Greens: "GRN",
  "One Nation": "ONP", Independent: "IND", "Liberal Democrats": "LDP", Libertarian: "LBT",
};

/** Short party code for tables, e.g. "ALP", "GRN", "VS" (initials for smaller parties). */
export function partyAbbr(name: string): string {
  const short = party(name).short;
  if (ABBREVIATIONS[short]) return ABBREVIATIONS[short];
  const words = short.replace(/[’']s\b/g, "").split(/[\s-]+/).filter((w) => w && !/^(of|the|and|for|party)$/i.test(w));
  return words.map((w) => w[0].toUpperCase()).join("").slice(0, 4) || short.slice(0, 3).toUpperCase();
}

/** Electoral-commission style "PEARSON, Danny" or "McLELLAND-HOWE, Vyonne" -> "Danny Pearson". */
export function displayName(raw: string): string {
  const [surname, given] = raw.split(",").map((s) => s.trim());
  if (!given) return raw;
  return `${given} ${titleCase(surname)}`;
}

/** "McLELLAND-HOWE" -> "McLelland-Howe", "O'BRIEN" -> "O'Brien". */
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase())
    .replace(/\bMc(\p{L})/gu, (_, ch) => "Mc" + ch.toUpperCase());
}

/** Loose name key for matching the same person across sources ("Danny Pearson" ~ "PEARSON, Danny"). */
export function nameKey(name: string): string {
  const full = name.includes(",") ? displayName(name) : name;
  const parts = full.toLowerCase().replace(/[^a-z\s-]/g, "").split(/\s+/).filter(Boolean);
  return `${parts[0] ?? ""} ${parts[parts.length - 1] ?? ""}`;
}

/** "South-West Coast" -> "south-west-coast" */
export function slugify(name: string): string {
  return name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export type DivisionKind = { label: string; detail: string } | null;

/**
 * What kind of question a division decided, read only from its official title
 * (no interpretation): amendments and procedural motions are flagged; other
 * bill stages are reported as named.
 */
export function divisionKind(officialTitle: string): DivisionKind {
  // Only the stage text after the bill or motion name counts: bill names often
  // contain "Amendment" ("Online Safety Amendment Bill"). Older titles use " - ".
  const { stage } = splitDivisionName(officialTitle);
  const stagePart = stage ?? officialTitle.split(" - ").slice(1).join(" - ");
  if (/\bamendments?\b/i.test(stagePart)) {
    return { label: "Amendment", detail: "A vote on changing the text of a bill or motion, not on passing it." };
  }
  if (/suspension of standing|standing and sessional orders|\bclosure\b|\bgag\b|adjourn|^business\b/i.test(officialTitle)) {
    return { label: "Procedural motion", detail: "A vote on how Parliament conducts its business, not on a law itself." };
  }
  return null;
}

/**
 * One definition of participation everywhere: the share of recorded votes
 * (divisions) a member was eligible for in which they voted, over their whole
 * record on They Vote For You.
 */
export const PARTICIPATION_LABEL = "Recorded-vote participation";
export const PARTICIPATION_DEFINITION =
  "The share of recorded votes (divisions) they were eligible for in which they voted, across their full record on They Vote For You. Divisions are only part of parliamentary work.";

export function participation(attended: number | null, possible: number | null): number | null {
  return attended === null || !possible ? null : (attended / possible) * 100;
}

/**
 * Share of a postcode's residents in an area, for split postcodes. Shares come
 * from 2021 Census population; tiny shares are shown as "under 1%" rather than 0%.
 */
export function residentShare(share: number): string {
  const pct = share * 100;
  return pct < 1 ? "under 1%" : `about ${Math.round(pct)}%`;
}

/**
 * A winning margin in percentage points. Close margins keep more precision so a
 * real (non-zero) margin never displays as "0.0"; anything under 0.01 says so.
 */
export function formatMargin(points: number): string {
  const m = Math.abs(points);
  if (m === 0) return "0 pts";
  if (m < 0.01) return "under 0.01 pts";
  if (m < 0.1) return `${m.toFixed(2)} pts`;
  return `${m.toFixed(1)} pts`;
}

/**
 * They Vote For You's own category for a person on a policy. Displayed as
 * sourced, never recomputed from the score: TVFY decides "not enough" and its
 * band edges itself.
 */
export const TVFY_CATEGORIES: Record<string, { label: string; band: number | null }> = {
  against3: { label: "Voted consistently against", band: 0 },
  against2: { label: "Voted almost always against", band: 1 },
  against1: { label: "Voted generally against", band: 2 },
  mixture: { label: "Voted a mixture of for and against", band: 3 },
  for1: { label: "Voted generally for", band: 4 },
  for2: { label: "Voted almost always for", band: 5 },
  for3: { label: "Voted consistently for", band: 6 },
  not_enough: { label: "Not enough votes to say", band: null },
};

/** Label for a position: TVFY's category when we have it, else (older data) derived from the score. */
export function positionLabel(category: string | null | undefined, agreement: number | null, voted = true): string {
  if (!voted || agreement === null) return "Has never voted on";
  if (category && TVFY_CATEGORIES[category]) return TVFY_CATEGORIES[category].label;
  return agreementLabel(agreement, voted);
}

export function isNotEnough(category: string | null | undefined): boolean {
  return category === "not_enough";
}

const STATE_ABBRS = ["NSW", "VIC", "QLD", "SA", "WA", "TAS", "NT", "ACT"];

/**
 * Splits a suburb search like "Ascot Vale VIC 3032" or "richmond, vic" into the suburb name
 * and an optional state. A trailing postcode is dropped: the suburb alone is more precise.
 */
export function parseSuburbQuery(q: string): { name: string; state?: string } {
  let name = q.replace(/[\s,]+\d{3,4}$/, "").trim();
  const m = name.match(/^(.+?)[\s,]+([a-z]{2,3})$/i);
  const state = m && STATE_ABBRS.includes(m[2].toUpperCase()) ? m[2].toUpperCase() : undefined;
  if (state) name = m![1];
  return { name: name.replace(/,$/, "").trim(), ...(state && { state }) };
}

/** "Richmond (Mackay - Qld)" -> "near Mackay": the ABS's disambiguating region, if it has one beyond the state. */
export function localityRegion(locality: string): string | null {
  const region = locality.match(/\((.+) - [^)]+\)$/)?.[1];
  return region ? `near ${region}` : null;
}
