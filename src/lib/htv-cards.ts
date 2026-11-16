/**
 * How-to-vote cards registered with the VEC: parsing its "Find how-to-vote cards" page and the
 * per-district tables that page loads, and matching each card to a candidate on the ballot.
 * We keep links to the VEC's copies only: the cards belong to the parties and candidates, and
 * the VEC keeps adding and replacing them during the registration period.
 */
import { decode } from "./vec-results";
import { nameKey, party } from "./format";

export type HtvCategory = "party" | "independent" | "non-candidate";
export type HtvCard = {
  district: string;
  category: HtvCategory;
  /** As the VEC shows it: a party's short name, an independent's ballot name ("DRAGWIDGE, Georgie") or a person. */
  registered_by: string;
  /** ISO date. */
  registered: string;
  /** The VEC's registration number, unique across the election. */
  number: number;
  /** Single (one district), Combined (more than one) or Multiple (every district the party contests). */
  type: "Single" | "Combined" | "Multiple";
  url: string;
};

/** data/vic/how-to-vote-cards.json, written by scripts/vic/fetch-htv-cards.ts. */
export type HtvCardsFile = { election_id: string; source: string; fetched_at: string; cards: HtvCard[] };

/** The table each category is loaded from, keyed by the VEC's own category names. */
export const HTV_CATEGORIES: Record<HtvCategory, string> = {
  party: "District cards by party",
  independent: "District cards by independent candidate",
  "non-candidate": "District cards by non-candidate registrations",
};

/** Each district on the index page, with the id its tables are requested by. */
export function parseHtvIndex(html: string): { district: string; areaId: string }[] {
  const out = new Map<string, string>();
  for (const m of html.matchAll(/data-area-id="([^"]+)"\s+data-area-name="([^"]+)"\s+data-area-type="district"/g)) {
    const district = decode(m[2]).replace(/ District$/, "");
    if (!out.has(district)) out.set(district, m[1]);
  }
  if (!out.size) throw new Error("No districts found on the how-to-vote cards page: has its layout changed?");
  return [...out].map(([district, areaId]) => ({ district, areaId }));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function isoDate(s: string): string {
  const m = s.match(/^(\d{1,2}) (\w{3})\w* (\d{4})$/);
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  if (!m || month < 0) throw new Error(`Unreadable registration date "${s}"`);
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

function cardType(s: string | undefined): HtvCard["type"] {
  if (!s) return "Single"; // independents' table has no type column: theirs cover one district
  if (/^single/i.test(s)) return "Single";
  if (/^combined/i.test(s)) return "Combined";
  if (/^(multiple|mehtvc)/i.test(s)) return "Multiple";
  throw new Error(`Unknown card type "${s}"`);
}

/**
 * One district's table for one category. Columns are found by their headings, since the
 * independents' table has no type column. A table with no rows means no cards yet.
 */
export function parseHtvTable(html: string, district: string, category: HtvCategory, base = "https://www.vec.vic.gov.au"): HtvCard[] {
  const headers = [...(html.match(/<thead[\s\S]*?<\/thead>/)?.[0] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => decode(m[1]).toLowerCase());
  const body = html.match(/<tbody[\s\S]*?<\/tbody>/)?.[0];
  if (!body) {
    if (/<table/i.test(html)) throw new Error(`${district}: a card table without a body`);
    return [];
  }
  const col = (name: string) => headers.findIndex((h) => h.startsWith(name));
  const by = col("registered by");
  const at = { by: by >= 0 ? by : col("party / candidate / stakeholder"), date: col("registration date"), number: col("registration number"), type: col("htvc type"), card: col("how-to-vote card") };
  if (at.by < 0 || at.date < 0 || at.number < 0 || at.card < 0) throw new Error(`${district}: unexpected card table columns: ${headers.join(", ")}`);
  return [...body.matchAll(/<tr[\s\S]*?<\/tr>/g)].map((row) => {
    const cells = [...row[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    const href = cells[at.card]?.match(/href="([^"]+)"/)?.[1];
    if (!href) throw new Error(`${district}: a card without a link (${decode(row[0])})`);
    return {
      district,
      category,
      registered_by: decode(cells[at.by]),
      registered: isoDate(decode(cells[at.date])),
      number: Number(decode(cells[at.number])),
      type: cardType(at.type >= 0 ? decode(cells[at.type]) : undefined),
      url: new URL(decode(href), base).href,
    };
  });
}

/**
 * Compares party names whatever their spelling: our list has the VEC's registered names
 * ("Family First Victoria", "Libertarian Party (formerly Liberal Democrats)") and the card
 * tables its short ones ("Family First", "Libertarian Party").
 */
export function partyKey(name: string): string {
  const short = party(name.replace(/\([^)]*\)/g, " ").replace(/\s+-\s+.*$/, "").trim()).short;
  return short
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["the", "party", "of", "australia", "australian", "victoria", "victorian", "division", "branch", "inc"].includes(w))
    .join(" ");
}

type Candidate = { name: string; party: string };
export type CandidateCards<C extends Candidate> = { candidate: C; cards: HtvCard[] };

/**
 * Pairs a district's cards with its candidates. A party's cards go to its candidate there,
 * and any other card to the candidate of that name. Anything else (a card from someone
 * not on the ballot, or a party name we can't place) is returned in `others`, never guessed.
 */
export function matchCards<C extends Candidate>(candidates: C[], cards: HtvCard[]): { byCandidate: CandidateCards<C>[]; others: HtvCard[] } {
  const byCandidate = candidates.map((candidate) => ({ candidate, cards: [] as HtvCard[] }));
  const others: HtvCard[] = [];
  for (const card of [...cards].sort((a, b) => a.registered.localeCompare(b.registered) || a.number - b.number)) {
    let hits: CandidateCards<C>[] = [];
    if (card.category === "party") {
      const key = partyKey(card.registered_by);
      hits = byCandidate.filter((b) => !/^independent$/i.test(b.candidate.party) && partyKey(b.candidate.party) === key);
    } else {
      // Some candidates register as "non-candidate" ("Caroline White", "Steve Manning Independent"):
      // theirs too when the name is a candidate's here, first and last name alike.
      const key = nameKey(card.registered_by.replace(/\s+independent$/i, ""));
      hits = byCandidate.filter((b) => nameKey(b.candidate.name) === key);
    }
    if (hits.length === 1) hits[0].cards.push(card);
    else others.push(card);
  }
  return { byCandidate, others };
}
