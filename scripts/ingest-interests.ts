/**
 * Loads the registers of interests from Peculiar Interests (ANU Cybernetics,
 * https://github.com/ANUcybernetics/peculiar-interests), an open CC BY 4.0
 * dataset that parses the official House PDFs and Senate register nightly.
 *
 *   npm run ingest:interests
 *
 * Run after `npm run ingest`, so statements can be matched to members.
 */
import type Database from "better-sqlite3";
import { pathToFileURL } from "node:url";
import { openWritableDb, setMeta } from "../src/lib/db";

const API = "https://anucybernetics.github.io/peculiar-interests/api/v1";

type Holder = "self" | "spouse" | "dependent" | "unspecified";
type Statement = {
  aph_id: string;
  chamber: "house" | "senate";
  display_name: string;
  family_name: string;
  given_names: string;
  last_updated: string | null;
  source: { url: string | null; kind: string } | null;
  extraction: { method: string; notes: string[] };
  interests: { category: string; holder: Holder; fields: Record<string, string> }[];
  alterations: {
    kind: "addition" | "deletion";
    category: string | null;
    holder: Holder;
    details: string;
    date_submitted: string | null;
    date_processed: string | null;
  }[];
};
type RosterPerson = {
  aph_id: string;
  chamber: "house" | "senate";
  family_name: string;
  given_names: string;
  preferred_name: string | null;
  state: string;
  electorate: string | null;
};

// The roster abbreviates states; TVFY senators use a mix of abbreviations and full names.
const STATE_NAMES: Record<string, string[]> = {
  NSW: ["NSW", "New South Wales"],
  VIC: ["Victoria", "VIC"],
  QLD: ["Queensland", "QLD"],
  WA: ["WA", "Western Australia"],
  SA: ["SA", "South Australia"],
  TAS: ["Tasmania", "TAS"],
  ACT: ["ACT", "Australian Capital Territory"],
  NT: ["NT", "Northern Territory"],
};

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API}/${path}`);
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
  return (await res.json()) as T;
}

/** Find the They Vote For You person for an APH register entry. */
function matcher(db: Database.Database) {
  const byElectorate = db.prepare(
    "SELECT id FROM people WHERE house = 'representatives' AND electorate = ? AND votes_possible IS NOT NULL",
  );
  const senators = db
    .prepare("SELECT id, first_name, last_name, electorate FROM people WHERE house = 'senate' AND votes_possible IS NOT NULL")
    .all() as { id: number; first_name: string; last_name: string; electorate: string }[];

  return (p: RosterPerson): number | null => {
    if (p.chamber === "house") {
      return (byElectorate.get(p.electorate) as { id: number } | undefined)?.id ?? null;
    }
    const states = STATE_NAMES[p.state] ?? [p.state];
    const firstNames = [p.preferred_name, p.given_names.split(" ")[0]].filter(Boolean).map((n) => n!.toLowerCase());
    const candidates = senators.filter(
      (s) => s.last_name.toLowerCase() === p.family_name.toLowerCase() && states.includes(s.electorate),
    );
    if (candidates.length === 1) return candidates[0].id;
    return candidates.find((s) => firstNames.includes(s.first_name.toLowerCase()))?.id ?? null;
  };
}

function summarise(fields: Record<string, string>): string {
  return Object.values(fields).filter(Boolean).join(" — ");
}

export async function ingestInterests(db: Database.Database) {
  setMeta(db, "interests_attempted_at", new Date().toISOString());
  const index = await get<{ generated_at?: string }>("index.json").catch(() => ({ generated_at: undefined }));
  const [statements, roster] = await Promise.all([
    get<Statement[]>("statements.json"),
    get<RosterPerson[]>("people.json"),
  ]);
  const rosterById = new Map(roster.map((p) => [p.aph_id, p]));
  const match = matcher(db);

  const insertStatement = db.prepare(`
    INSERT INTO interest_statements (aph_id, person_id, chamber, display_name, last_updated, source_url, method, unverified, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertInterest = db.prepare(
    "INSERT INTO interests (aph_id, category, holder, summary, fields) VALUES (?, ?, ?, ?, ?)",
  );
  const insertAlteration = db.prepare(
    "INSERT INTO interest_alterations (aph_id, kind, category, holder, details, date) VALUES (?, ?, ?, ?, ?, ?)",
  );

  const unmatched: string[] = [];
  db.transaction(() => {
    // Full replace: the source is a complete snapshot of the current parliament.
    db.exec("DELETE FROM interest_alterations; DELETE FROM interests; DELETE FROM interest_statements;");
    for (const s of statements) {
      const rosterPerson = rosterById.get(s.aph_id);
      const personId = rosterPerson ? match(rosterPerson) : null;
      if (!personId) unmatched.push(s.display_name);

      // Scanned statements are transcribed by a model and flagged until a person checks them.
      const unverified = s.extraction.method === "ocr" && !s.extraction.notes.some((n) => /checked by/i.test(n) && !/not yet/i.test(n));
      insertStatement.run(
        s.aph_id,
        personId,
        s.chamber,
        s.display_name,
        s.last_updated,
        s.source?.url ?? null,
        s.extraction.method,
        unverified ? 1 : 0,
        JSON.stringify(s.extraction.notes),
      );
      for (const i of s.interests) {
        insertInterest.run(s.aph_id, i.category, i.holder, summarise(i.fields), JSON.stringify(i.fields));
      }
      for (const a of s.alterations) {
        insertAlteration.run(s.aph_id, a.kind, a.category, a.holder, a.details, a.date_submitted ?? a.date_processed);
      }
    }
  })();

  setMeta(db, "interests_updated_at", new Date().toISOString());
  if (index.generated_at) setMeta(db, "interests_source_published_at", index.generated_at);
  console.log(`Interests: ${statements.length} statements loaded`);
  if (unmatched.length) console.log(`  not matched to a current member: ${unmatched.join("; ")}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  ingestInterests(openWritableDb()).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
