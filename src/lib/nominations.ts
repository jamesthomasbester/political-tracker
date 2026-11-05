/**
 * Turns an electoral commission's official candidate list into candidate records,
 * keeping the profiles already written for announced candidates. Pure functions,
 * so the import script and the tests share them; see scripts/vic/import-nominations.ts.
 *
 * The list is official, so it is checked strictly: an unknown district, a
 * missing ballot position, or a district left out is an error, never a guess.
 */
import { displayName, nameKey, party, slugify, titleCase } from "./format";

export type Source = { label: string; url: string; accessed?: string };
export type CandidateRecord = {
  district: string;
  name: string;
  party: string;
  status: "announced" | "nominated";
  /** Position on the ballot paper, from the VEC's draw; null until nominated. */
  ballot_position?: number | null;
  website: string | null;
  bio: string | null;
  sources: Source[];
  reviewed: boolean;
  listed_by: Source;
  no_longer_listed?: boolean;
};

export type Nomination = { district: string; position: number; name: string; party: string };

/** Header spellings each field may use, compared after normalising case, spaces and punctuation. */
const COLUMNS = {
  district: ["district", "electoral district", "district name", "electorate", "electorate name"],
  position: ["ballot position", "ballot paper position", "ballot order", "ballot paper order", "position", "draw position", "order"],
  name: ["name", "candidate", "candidate name", "ballot paper name", "ballot name", "full name"],
  surname: ["surname", "last name", "family name"],
  given: ["given names", "given name", "first name", "first names", "other names"],
  party: ["party", "political party", "registered political party", "party name", "affiliation", "party affiliation", "ballot paper party name", "party ballot name"],
  house: ["house", "chamber", "election", "contest", "election type"],
} as const;

const normHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function findColumn(headers: string[], field: keyof typeof COLUMNS): string | null {
  const wanted = new Set<string>(COLUMNS[field]);
  return headers.find((h) => wanted.has(normHeader(h))) ?? null;
}

/** "TAYLOR, Nina" or "Nina TAYLOR" -> "Nina Taylor"; names already in mixed case are kept. */
export function ballotName(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  if (s.includes(",")) {
    // "TAYLOR, NINA": given names in capitals too get the same title case as the surname.
    const [last, given] = s.split(/,(.*)/s).map((p) => p.trim());
    return displayName(`${last}, ${given && given === given.toUpperCase() ? titleCase(given) : given}`);
  }
  // "Nina TAYLOR": a trailing run of all-capital words is the surname.
  const words = s.split(" ");
  let i = words.length;
  while (i > 1 && /^[\p{Lu}'’-]{2,}$/u.test(words[i - 1])) i--;
  return i < words.length && i > 0 ? displayName(`${words.slice(i).join(" ")}, ${words.slice(0, i).join(" ")}`) : s;
}

/** A blank party, or the VEC's words for no party, is shown as Independent (as the announced list does). */
function partyName(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  return !s || /^(independent|ind\.?|ungrouped|no party|not affiliated|-+)$/i.test(s) ? "Independent" : s;
}

/** District as the VEC may write it ("Albert Park District", "ALBERT PARK") -> our name, or null. */
function matchDistrict(raw: string, districts: Map<string, string>): string | null {
  return districts.get(slugify(raw.replace(/\s+district$/i, "").trim())) ?? null;
}

/**
 * Reads the official list's rows (from csvRecords). Throws one error listing every
 * problem found, so a malformed file is fixed in one pass rather than one row at a time.
 */
export function parseNominations(
  rows: Record<string, string>[],
  districtNames: string[],
  { partial = false }: { partial?: boolean } = {},
): Nomination[] {
  if (rows.length === 0) throw new Error("The candidate list has no rows.");
  const headers = Object.keys(rows[0]);
  const col = Object.fromEntries((Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).map((f) => [f, findColumn(headers, f)])) as Record<
    keyof typeof COLUMNS,
    string | null
  >;
  const missing = [
    !col.district && "district",
    !col.position && "ballot position",
    !col.name && !col.surname && "candidate name (or surname)",
    !col.party && "party",
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(`Couldn't find a column for: ${missing.join(", ")}. Columns in the file: ${headers.map((h) => JSON.stringify(h)).join(", ")}.`);
  }

  const districts = new Map(districtNames.map((d) => [slugify(d), d]));
  const problems: string[] = [];
  const out: Nomination[] = [];
  rows.forEach((row, i) => {
    const line = `row ${i + 2}`; // the header is row 1
    if (col.house) {
      const house = row[col.house];
      if (/council|region/i.test(house)) return; // Legislative Council rows: not this import
      if (!/assembly|district|lower/i.test(house)) {
        problems.push(`${line}: can't tell which house "${house}" is`);
        return;
      }
    }
    const district = matchDistrict(row[col.district!] ?? "", districts);
    if (!district) problems.push(`${line}: unknown district "${row[col.district!]}"`);
    const position = Number(row[col.position!]);
    if (!Number.isInteger(position) || position < 1) problems.push(`${line}: ballot position "${row[col.position!]}" isn't a whole number`);
    const raw = col.name ? row[col.name] : `${row[col.surname!] ?? ""}, ${col.given ? row[col.given] : ""}`;
    const name = ballotName(raw.replace(/^,\s*|,\s*$/g, ""));
    if (!name) problems.push(`${line}: no candidate name`);
    if (district && name && Number.isInteger(position) && position >= 1) out.push({ district, position, name, party: partyName(row[col.party!] ?? "") });
  });

  const byDistrict = new Map<string, Nomination[]>();
  for (const n of out) byDistrict.set(n.district, [...(byDistrict.get(n.district) ?? []), n]);
  for (const [district, list] of byDistrict) {
    const positions = list.map((n) => n.position).sort((a, b) => a - b);
    if (positions.some((p, i) => p !== i + 1)) problems.push(`${district}: ballot positions should run 1 to ${list.length}, got ${positions.join(", ")}`);
    const names = list.map((n) => nameKey(n.name));
    const dupes = names.filter((k, i) => names.indexOf(k) !== i);
    if (dupes.length) problems.push(`${district}: the same name appears twice (${dupes.join(", ")})`);
  }
  const absent = districtNames.filter((d) => !byDistrict.has(d));
  if (absent.length && !partial) {
    problems.push(`${absent.length} district(s) have no candidates: ${absent.join(", ")}. If the list really is incomplete, re-run with --partial.`);
  }
  if (problems.length) throw new Error(`The candidate list has ${problems.length} problem(s):\n  ${problems.join("\n  ")}`);
  return out.sort((a, b) => a.district.localeCompare(b.district) || a.position - b.position);
}

const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const surname = (name: string) => letters(name.trim().split(/\s+/).pop() ?? "");
const firstName = (name: string) => letters(name.trim().split(/\s+/)[0] ?? "");

export type MergeReport = {
  /** Official name and the announced record it was matched to, when the names differ. */
  renamed: { district: string; from: string; to: string; how: "name" | "surname and first name" | "surname and party" }[];
  added: Nomination[];
  /** Announced candidates who aren't on the official list. */
  notNominated: CandidateRecord[];
  nominated: number;
};

/**
 * Applies the official list to the existing records. Announced candidates are matched
 * within their district, first by name; failing that by surname plus either a first
 * name that is a shortening of the other ("Tim"/"Timothy") or the same party, and only
 * when exactly one person fits. Matched records keep their profile, sources and
 * review status and take the official name, party and ballot position. Announced
 * candidates who didn't nominate are flagged no_longer_listed, never deleted.
 * Districts missing from the list (a --partial import) are left as they were.
 */
export function mergeNominations(existing: CandidateRecord[], nominations: Nomination[], listedBy: Source): { candidates: CandidateRecord[]; report: MergeReport } {
  const report: MergeReport = { renamed: [], added: [], notNominated: [], nominated: nominations.length };
  const imported = new Set(nominations.map((n) => n.district));
  const untouched = existing.filter((c) => !imported.has(c.district));
  const out: CandidateRecord[] = [...untouched];

  for (const district of imported) {
    const pool = existing.filter((c) => c.district === district);
    const used = new Set<CandidateRecord>();
    const official = nominations.filter((n) => n.district === district);
    const matches = new Map<Nomination, { prev: CandidateRecord; how: MergeReport["renamed"][number]["how"] }>();

    // Exact names first, so a fuzzy match can't take a record that has an exact one.
    for (const n of official) {
      const prev = pool.find((c) => !used.has(c) && nameKey(c.name) === nameKey(n.name));
      if (prev) used.add(prev), matches.set(n, { prev, how: "name" });
    }
    for (const n of official) {
      if (matches.has(n)) continue;
      const sameSurname = pool.filter((c) => !used.has(c) && surname(c.name) === surname(n.name));
      const given = firstName(n.name);
      const byFirst = sameSurname.filter((c) => {
        const f = firstName(c.name);
        return f.length >= 2 && given.length >= 2 && (f.startsWith(given) || given.startsWith(f));
      });
      const byParty = sameSurname.filter((c) => party(c.party).short === party(n.party).short);
      const pick = byFirst.length === 1 ? { prev: byFirst[0], how: "surname and first name" as const } : byParty.length === 1 ? { prev: byParty[0], how: "surname and party" as const } : null;
      if (pick) used.add(pick.prev), matches.set(n, pick);
    }

    for (const n of official) {
      const m = matches.get(n);
      if (m && m.prev.name !== n.name) report.renamed.push({ district, from: m.prev.name, to: n.name, how: m.how });
      if (!m) report.added.push(n);
      const prev = m?.prev;
      const record: CandidateRecord = {
        district,
        name: n.name,
        party: n.party,
        status: "nominated",
        ballot_position: n.position,
        website: prev?.website ?? null,
        bio: prev?.bio ?? null,
        sources: prev?.sources ?? [],
        reviewed: prev?.reviewed ?? false,
        listed_by: listedBy,
      };
      out.push(record);
    }
    for (const c of pool) {
      if (used.has(c)) continue;
      if (!c.no_longer_listed) report.notNominated.push(c);
      out.push({ ...c, ballot_position: null, no_longer_listed: true });
    }
  }

  // One record per name per district: it's the database key.
  const keys = new Set<string>();
  for (const c of out) {
    const k = `${c.district}|${c.name}`;
    if (keys.has(k)) throw new Error(`Two records would be called ${c.name} in ${c.district}; fix data/vic/candidates.json by hand.`);
    keys.add(k);
  }
  out.sort(
    (a, b) =>
      a.district.localeCompare(b.district) ||
      (a.ballot_position ?? Infinity) - (b.ballot_position ?? Infinity) ||
      a.name.localeCompare(b.name),
  );
  return { candidates: out, report };
}
