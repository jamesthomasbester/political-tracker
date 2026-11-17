/**
 * Reading the preference order a how-to-vote card recommends for a Legislative Assembly district.
 *
 * Each card is read from the words in its PDF and their positions on the page (`pdftotext -bbox`).
 * A candidate is found by their ballot name ("DRAGWIDGE, Georgie"), and their number is the
 * small whole number just to the left of it on the same line. Nothing is guessed: an order is
 * only "complete" if every candidate in the district has exactly one number and the numbers run
 * 1 to N. Anything else is kept for someone to read by hand.
 *
 * Victoria's lower house uses full preferential voting, so a complete order ranks everyone.
 */

export type Word = { text: string; x0: number; y0: number; x1: number; y1: number };
export type Page = Word[];

/**
 * - complete: every candidate numbered, 1 to N, no repeats.
 * - first-only: the card only gives a 1 (and leaves the rest to the voter). Set by hand only.
 * - partial: some numbers were read, but not a full order; needs reading by hand.
 * - unreadable: the candidates' names are on the card but their numbers aren't text (drawn as images).
 * - not-on-card: none of this district's candidates are named on the card (it covers other districts, or is an image).
 */
export type PreferenceStatus = "complete" | "first-only" | "partial" | "unreadable" | "not-on-card";

export type Reading = {
  status: PreferenceStatus;
  /** Candidate names in the card's order, best first. Only for complete and first-only. */
  order: string[] | null;
  /** The number read beside each candidate, for anyone checking a partial reading. */
  numbers: Record<string, number[]>;
  issues: string[];
  /** Each number word an order was read from, and its page (0-based), for checking it's visible. */
  used: { page: number; word: Word }[];
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m),
  );

/** The pages of `pdftotext -bbox` output. */
export function parseBbox(xml: string): Page[] {
  return [...xml.matchAll(/<page\b[\s\S]*?<\/page>/g)].map((page) =>
    [...page[0].matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/word>/g)].map((m) => ({
      text: unescape(m[5]),
      x0: Number(m[1]),
      y0: Number(m[2]),
      x1: Number(m[3]),
      y1: Number(m[4]),
    })),
  );
}

/** "Venditti-Taylor," -> "VENDITTITAYLOR"; accents and punctuation don't count. */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");

type Anchor = { candidate: string; word: Word; comma: boolean };

/**
 * Where each candidate's name appears. The ballot form "SURNAME, Given" is preferred; a name
 * written "Given Surname" is used only for a candidate with no ballot-form match. Surnames of
 * one to three words are tried, since we only hold the name as "Given Surname".
 */
function anchors(page: Page, candidates: string[]): Anchor[] {
  const out: Anchor[] = [];
  const sameLine = (a: Word, b: Word) => Math.abs(a.y0 - b.y0) < 2 && b.x0 > a.x0;
  for (const candidate of candidates) {
    const tokens = candidate.split(/\s+/).map(norm).filter(Boolean);
    const found: Anchor[] = [];
    for (let k = 1; k <= Math.min(3, tokens.length - 1); k++) {
      const surname = tokens.slice(-k).join("");
      const given = tokens[0];
      for (let i = 0; i + k <= page.length; i++) {
        const run = page.slice(i, i + k);
        if (run.some((w, j) => j > 0 && !sameLine(run[j - 1], w))) continue;
        const last = run[k - 1];
        if (!/,$/.test(last.text) || run.map((w) => norm(w.text)).join("") !== surname) continue;
        // The given name follows on the same line, unless the card breaks the line there.
        const next = page[i + k];
        if (next && sameLine(last, next) && !norm(next.text).startsWith(given.slice(0, 1))) continue;
        found.push({ candidate, word: run[0], comma: true });
      }
    }
    if (!found.length) {
      // "Georgie DRAGWIDGE": the first given name, then the surname, on one line.
      for (let i = 0; i + 1 < page.length; i++) {
        if (norm(page[i].text) !== tokens[0]) continue;
        for (let k = 1; k <= Math.min(3, tokens.length - 1); k++) {
          const run = page.slice(i + 1, i + 1 + k);
          if (run.length < k || ![page[i], ...run].every((w, j, a) => j === 0 || sameLine(a[j - 1], w))) continue;
          if (run.map((w) => norm(w.text)).join("") === tokens.slice(-k).join("")) found.push({ candidate, word: page[i], comma: false });
        }
      }
    }
    out.push(...found);
  }
  return out;
}

/** The box number belonging to a name: a whole number ending just left of it, level with it. */
function numberFor(anchor: Word, numbers: Word[]): Word | undefined {
  const height = anchor.y1 - anchor.y0;
  const mid = (anchor.y0 + anchor.y1) / 2;
  let best: { w: Word; d: number } | undefined;
  for (const w of numbers) {
    const gap = anchor.x0 - w.x1;
    const off = Math.abs((w.y0 + w.y1) / 2 - mid);
    if (gap < -1 || gap > Math.max(60, height * 6) || off > Math.max(height, (w.y1 - w.y0) / 2)) continue;
    const d = gap + off * 3;
    if (!best || d < best.d) best = { w, d };
  }
  return best?.w;
}

/**
 * The order a card recommends for one district, given that district's candidates (as
 * "Given Surname"). Every page is read; a name repeated with the same number is fine.
 */
export function readPreferences(pages: Page[], candidates: string[]): Reading {
  const n = candidates.length;
  const values = new Map<string, Set<number>>(candidates.map((c) => [c, new Set()]));
  const issues: string[] = [];
  let named = 0;
  const usedWords: Reading["used"] = [];
  for (const [pageIndex, page] of pages.entries()) {
    const numbers = page.filter((w) => /^\d{1,2}$/.test(w.text) && Number(w.text) >= 1 && Number(w.text) <= n);
    const found = anchors(page, candidates);
    named += new Set(found.map((a) => a.candidate)).size;
    const used = new Map<Word, string>();
    for (const a of found) {
      const w = numberFor(a.word, numbers);
      if (!w) continue;
      const other = used.get(w);
      if (other && other !== a.candidate) {
        issues.push(`One number was read for both ${other} and ${a.candidate}`);
        continue;
      }
      if (!used.has(w)) usedWords.push({ page: pageIndex, word: w });
      used.set(w, a.candidate);
      values.get(a.candidate)!.add(Number(w.text));
    }
  }
  const numbersOut = Object.fromEntries([...values].filter(([, v]) => v.size).map(([c, v]) => [c, [...v].sort((a, b) => a - b)]));
  if (!named) return { status: "not-on-card", order: null, numbers: {}, issues, used: [] };
  const read = [...values].filter(([, v]) => v.size);
  if (!read.length) return { status: "unreadable", order: null, numbers: {}, issues: [...issues, "The candidates are named but no numbers could be read beside them"], used: [] };

  for (const [c, v] of read) if (v.size > 1) issues.push(`${c} has more than one number (${[...v].join(", ")})`);
  const single = read.filter(([, v]) => v.size === 1).map(([c, v]) => ({ c, v: [...v][0] }));
  const counts = new Map<number, string[]>();
  for (const { c, v } of single) counts.set(v, [...(counts.get(v) ?? []), c]);
  for (const [v, cs] of counts) if (cs.length > 1) issues.push(`${cs.join(" and ")} are both numbered ${v}`);

  if (!issues.length && single.length === n && counts.size === n) {
    return { status: "complete", order: single.sort((a, b) => a.v - b.v).map((s) => s.c), numbers: numbersOut, issues, used: usedWords };
  }
  // Only the 1 read: usually the other numbers are images (handwriting-style digits), so a
  // card that really gives only a 1 is recorded by hand, never decided from the text.
  if (!issues.length && single.length === 1 && single[0].v === 1) {
    return { status: "partial", order: null, numbers: numbersOut, issues: [`Only the 1 (${single[0].c}) was read: check whether the card numbers the other boxes`], used: usedWords };
  }
  const missing = candidates.filter((c) => !values.get(c)!.size);
  if (missing.length) issues.push(`No number read for ${missing.join(", ")}`);
  return { status: "partial", order: null, numbers: numbersOut, issues, used: usedWords };
}

/**
 * Whether a number in the PDF's text can be seen when the card is printed: some cards carry
 * numbers in their text that are covered by artwork (one Greens card holds a full order under
 * blank boxes). Given the greyscale pixels inside the number's box, a visible digit has dark and
 * light pixels; a hidden one is flat.
 */
export function inkVisible(pixels: Uint8Array | Buffer): boolean {
  let min = 255;
  let max = 0;
  for (const v of pixels) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return max - min >= 60;
}

/** data/vic/htv-preferences.json, written by scripts/vic/extract-htv-preferences.ts. */
export type HtvPreference = {
  district: string;
  number: number;
  /** The card's URL when it was read: a replaced card is read again and needs reviewing again. */
  url: string;
  /** The candidate the card belongs to (see matchCards), or null for others' cards. */
  candidate: string | null;
  status: PreferenceStatus;
  order: string[] | null;
  issues: string[];
  /** "text" when read from the PDF's text, "manual" when entered by hand from the card. */
  method: "text" | "manual";
  /** Only reviewed orders are published. */
  reviewed: boolean;
};
/** A full order read from the PDF's text with nothing flagged, not yet reviewed. */
export const isClean = (p: HtvPreference) => p.status === "complete" && p.method === "text" && !p.issues.length && !p.reviewed;

/** Reviewed, with an order to show: what the site publishes (for a card still registered at that URL). */
export const isPublishable = (p: HtvPreference) => p.reviewed && !!p.order && (p.status === "complete" || p.status === "first-only");

export type HtvPreferencesFile = { election_id: string; read_at: string; cards: HtvPreference[] };

/**
 * Where one candidate sits in an order, as a share from 1 (straight after the card's own
 * candidate) to 0 (last). The card's own candidate gets null: their place is 1 by definition.
 */
export function placeScore(order: string[], name: string, own: string | null): number | null {
  const rest = own && order[0] === own ? order.slice(1) : order;
  const i = rest.indexOf(name);
  if (i < 0 || name === own) return null;
  return rest.length === 1 ? 1 : 1 - i / (rest.length - 1);
}

/** "2nd", "11th", "last". */
export function ordinal(place: number, of: number): string {
  if (place === of && of > 1) return "last";
  const s = place % 100 >= 11 && place % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${place}${s}`;
}

/**
 * An order entered by hand: the number typed beside each candidate (in ballot order, blank for
 * none). Either every box is numbered 1 to N, or only the 1 is given.
 */
export function orderFromNumbers(names: string[], typed: string[]): { status: "complete" | "first-only"; order: string[] } | { error: string } {
  const values = typed.map((t) => t.trim());
  if (values.some((v) => v && !/^\d+$/.test(v))) return { error: "Boxes take whole numbers only." };
  const given = values.map((v, i) => ({ name: names[i], n: v ? Number(v) : null })).filter((g) => g.n !== null) as { name: string; n: number }[];
  if (given.length === 1 && given[0].n === 1) return { status: "first-only", order: [given[0].name] };
  if (given.length !== names.length) return { error: `Number every box (${given.length} of ${names.length} have a number), or give only the 1.` };
  const sorted = [...given].sort((a, b) => a.n - b.n);
  if (sorted.some((g, i) => g.n !== i + 1)) return { error: `The numbers must run 1 to ${names.length} with no repeats.` };
  return { status: "complete", order: sorted.map((g) => g.name) };
}
