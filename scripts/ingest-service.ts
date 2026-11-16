/**
 * Loads members' terms of service and ministerial and shadow ministerial roles
 * from OpenAustralia's hand-maintained data
 * (https://github.com/openaustralia/openaustralia-parser/tree/master/data),
 * plus Speakers' time in the chair from data/presiding-officers.json and
 * documented date corrections from data/ministry-corrections.json.
 *
 *   npm run ingest:service
 *
 * Run after `npm run ingest`, so terms can be matched to people. The files are
 * fetched at a pinned commit, recorded as the source version.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb, setMeta } from "../src/lib/db";
import { parseCsv } from "../src/lib/csv";
import { TVFY_ID_OFFSET, applyCorrections, nameIndex, parseOffices, parseTerms, type OfficeCorrection } from "../src/lib/oa-terms";

const REPO = "openaustralia/openaustralia-parser";

async function text(url: string): Promise<string> {
  // GitHub allows 60 unauthenticated API requests an hour per IP, and CodeBuild's IPs are shared,
  // so the nightly ingest sends the GITHUB_TOKEN it already has. Raw file downloads don't need it.
  const token = url.startsWith("https://api.github.com/") ? process.env.GITHUB_TOKEN : undefined;
  const res = await fetch(url, { headers: { "User-Agent": "political-tracker", ...(token && { Authorization: `Bearer ${token}` }) } });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return res.text();
}

/** The latest commit touching data/, so every file comes from the same version. */
async function latestDataCommit(): Promise<{ sha: string; date: string }> {
  const [c] = JSON.parse(await text(`https://api.github.com/repos/${REPO}/commits?path=data&per_page=1`));
  return { sha: c.sha, date: c.commit.committer.date };
}

export async function ingestService(db: Database.Database) {
  setMeta(db, "service_attempted_at", new Date().toISOString());
  const commit = await latestDataCommit();
  const raw = (f: string) => text(`https://raw.githubusercontent.com/${REPO}/${commit.sha}/data/${f}`).then(parseCsv);
  const [people, reps, senators, ministers, shadow] = await Promise.all(
    ["people.csv", "representatives.csv", "senators.csv", "ministers.csv", "shadow-ministers.csv"].map(raw),
  );

  const names = nameIndex(people);
  const parsed = [parseTerms(reps, "representatives", names), parseTerms(senators, "senate", names)];
  const offices = [parseOffices(ministers, "minister", names), parseOffices(shadow, "shadow", names)];
  const known = new Set((db.prepare("SELECT id FROM people").all() as { id: number }[]).map((r) => r.id));

  const presiding = JSON.parse(fs.readFileSync("data/presiding-officers.json", "utf8")) as {
    terms: { name: string; house: string; role: string; from: string; to: string | null }[];
  };
  const byName = db.prepare("SELECT id FROM people WHERE house = ? AND first_name || ' ' || last_name = ?");
  const corrections = JSON.parse(fs.readFileSync("data/ministry-corrections.json", "utf8")) as {
    corrections: (OfficeCorrection & { person: string })[];
  };
  const personByName = db.prepare("SELECT id FROM people WHERE first_name || ' ' || last_name = ?");

  const insertTerm = db.prepare(
    "INSERT OR REPLACE INTO service_terms (person_id, house, start_date, end_date, reason) VALUES (?, ?, ?, ?, ?)",
  );
  const insertOffice = db.prepare(
    "INSERT OR REPLACE INTO office_terms (person_id, kind, role, start_date, end_date, corrected) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const insertPresiding = db.prepare(
    "INSERT OR REPLACE INTO presiding_terms (person_id, house, role, start_date, end_date) VALUES (?, ?, ?, ?, ?)",
  );

  let loaded = 0;
  let officesLoaded = 0;
  const unmatchedPresiding: string[] = [];
  const unusedCorrections: string[] = [];
  db.transaction(() => {
    // Full replace: the source is the complete record.
    db.exec("DELETE FROM service_terms; DELETE FROM presiding_terms; DELETE FROM office_terms; DELETE FROM person_aph_ids;");
    const insertAph = db.prepare("INSERT INTO person_aph_ids (person_id, aph_id) VALUES (?, ?)");
    for (const r of people) {
      const id = Number(r[0]) + TVFY_ID_OFFSET;
      if (/^\d+$/.test(r[0]?.trim() ?? "") && r[1]?.trim() && known.has(id)) insertAph.run(id, r[1].trim().toUpperCase());
    }
    for (const { terms } of parsed) {
      for (const t of terms) {
        const id = t.personCount + TVFY_ID_OFFSET;
        if (!known.has(id)) continue; // before They Vote For You's records
        insertTerm.run(id, t.house, t.from, t.to, t.reason);
        loaded++;
      }
    }
    // Roles grouped by person, so each person's corrections apply to their own rows.
    const byPerson = new Map<number, { kind: "minister" | "shadow"; role: string; from: string; to: string | null; corrected?: boolean }[]>();
    for (const o of offices.flatMap((x) => x.offices)) {
      const id = o.personCount + TVFY_ID_OFFSET;
      if (!known.has(id)) continue;
      byPerson.set(id, [...(byPerson.get(id) ?? []), { kind: o.kind, role: o.role, from: o.from, to: o.to }]);
    }
    for (const c of corrections.corrections) {
      const row = personByName.get(c.person) as { id: number } | undefined;
      if (!row) {
        unusedCorrections.push(`${c.person}: ${c.role} (person not found)`);
        continue;
      }
      const result = applyCorrections(byPerson.get(row.id) ?? [], [c], (x) => ({ kind: "minister" as const, role: x.role, from: x.from, to: x.to ?? null }));
      byPerson.set(row.id, result.offices);
      for (const u of result.unused) unusedCorrections.push(`${c.person}: ${u.role} from ${u.replaces_from} (no such row)`);
    }
    for (const [id, rows] of byPerson) {
      for (const o of rows) {
        insertOffice.run(id, o.kind, o.role, o.from, o.to, o.corrected ? 1 : 0);
        officesLoaded++;
      }
    }
    for (const p of presiding.terms) {
      const rows = byName.all(p.house, p.name) as { id: number }[];
      if (rows.length !== 1) {
        unmatchedPresiding.push(p.name);
        continue;
      }
      insertPresiding.run(rows[0].id, p.house, p.role, p.from, p.to);
    }
  })();

  // People who voted but have no recorded term in that chamber fall back to inferred service.
  const withoutTerms = db
    .prepare(
      `SELECT DISTINCT p.first_name || ' ' || p.last_name AS name, d.house FROM votes v
       JOIN divisions d ON d.id = v.division_id JOIN people p ON p.id = v.person_id
       WHERE NOT EXISTS (SELECT 1 FROM service_terms t WHERE t.person_id = v.person_id AND t.house = d.house)`,
    )
    .all() as { name: string; house: string }[];

  setMeta(db, "service_source_version", commit.sha);
  setMeta(db, "service_source_published_at", commit.date);
  setMeta(db, "service_updated_at", new Date().toISOString());
  console.log(`Service terms: ${loaded} terms and ${officesLoaded} roles loaded (OpenAustralia ${commit.sha.slice(0, 7)}, ${commit.date})`);
  const skipped = [...parsed, ...offices].flatMap((p) => p.unmatched);
  if (skipped.length) console.log(`  rows not matched to a person: ${skipped.join("; ")}`);
  if (unusedCorrections.length) console.log(`  corrections not applied: ${unusedCorrections.join("; ")}`);
  // Current roles should agree with They Vote For You's list of current offices.
  const members = db.prepare("SELECT id, first_name || ' ' || last_name AS name, offices FROM people").all() as { id: number; name: string; offices: string | null }[];
  const current = db.prepare("SELECT role FROM office_terms WHERE person_id = ? AND end_date IS NULL");
  for (const p of members) {
    const tvfy = new Set<string>(JSON.parse(p.offices ?? "[]"));
    const oa = new Set((current.all(p.id) as { role: string }[]).map((r) => r.role));
    const diff = [...[...oa].filter((r) => !tvfy.has(r)).map((r) => `+${r}`), ...[...tvfy].filter((r) => !oa.has(r)).map((r) => `-${r}`)];
    if (diff.length) console.log(`  current roles differ from They Vote For You for ${p.name}: ${diff.join(", ")}`);
  }
  if (unmatchedPresiding.length) console.log(`  Speakers not matched: ${unmatchedPresiding.join("; ")}`);
  if (withoutTerms.length) console.log(`  voted with no recorded term (inferred instead): ${withoutTerms.map((r) => `${r.name} (${r.house})`).join("; ")}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  ingestService(openWritableDb()).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
