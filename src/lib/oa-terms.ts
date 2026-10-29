/**
 * Pure parsing for OpenAustralia's hand-maintained parliamentary data
 * (https://github.com/openaustralia/openaustralia-parser/tree/master/data):
 * people.csv (one row per person, keyed by "person count") and
 * representatives.csv / senators.csv (one row per term of service).
 *
 * They Vote For You uses the same people: its person id is 10000 + person count.
 */

export const TVFY_ID_OFFSET = 10000;

export type OaTerm = {
  personCount: number;
  house: "representatives" | "senate";
  from: string;
  to: string | null;
  reason: string | null;
};

/** "1.12.1984" or "01.02.1994 " → "1984-12-01". */
export function parseOaDate(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

const TITLES = /\b(the|hon|mr|mrs|ms|miss|dr|senator|sir|dame|lady|qc|sc|am|ao|ac|mp)\b\.?/g;

export function normaliseName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.,']/g, " ")
    .replace(TITLES, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** First and last name only, for spellings that differ in middle names. */
const shortName = (normalised: string) => {
  const parts = normalised.split(" ");
  return parts.length > 2 ? `~${parts[0]} ${parts[parts.length - 1]}` : normalised;
};

/**
 * Every spelling of each person's name in people.csv → their person count,
 * also keyed by first and last name alone. Names shared by two people map to
 * null, so they never match.
 */
export function nameIndex(peopleRows: string[][]): Map<string, number | null> {
  const index = new Map<string, number | null>();
  const add = (n: string, id: number) => index.set(n, index.has(n) && index.get(n) !== id ? null : id);
  for (const r of peopleRows) {
    if (!/^\d+$/.test(r[0]?.trim() ?? "")) continue;
    const id = Number(r[0]);
    const names = new Set([r[2], ...r.slice(4)].filter((n) => n && n.trim()).map(normaliseName));
    for (const n of names) {
      add(n, id);
      if (shortName(n) !== n) add(shortName(n), id);
    }
  }
  return index;
}

/** Exact spelling first, then first and last name alone. */
export function lookupName(names: Map<string, number | null>, name: string): number | null {
  const n = normaliseName(name);
  const exact = names.get(n);
  if (exact !== undefined) return exact;
  const parts = n.split(" ");
  return names.get(`~${parts[0]} ${parts[parts.length - 1]}`) ?? names.get(`${parts[0]} ${parts[parts.length - 1]}`) ?? null;
}

/**
 * Terms from representatives.csv or senators.csv rows (header and comment rows
 * are skipped). A row's own "person count" wins; otherwise its name is looked
 * up, and rows whose name is missing or ambiguous are returned as unmatched.
 */
export function parseTerms(
  rows: string[][],
  house: OaTerm["house"],
  names: Map<string, number | null>,
): { terms: OaTerm[]; unmatched: string[] } {
  const terms: OaTerm[] = [];
  const unmatched: string[] = [];
  for (const r of rows) {
    if (!/^\d+$/.test(r[0]?.trim() ?? "")) continue;
    const name = r[2]?.trim() ?? "";
    const from = parseOaDate(r[5] ?? "");
    const personCount = r[1]?.trim() ? Number(r[1]) : lookupName(names, name);
    if (!personCount || !from) {
      unmatched.push(name || `row ${r[0]}`);
      continue;
    }
    const reason = (r[8] ?? "").replace(/;/g, "").trim().replace(/\s+/g, "_") || null;
    terms.push({ personCount, house, from, to: parseOaDate(r[7] ?? ""), reason: reason === "still_in_office" ? null : reason });
  }
  return { terms, unmatched };
}
