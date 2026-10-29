/**
 * Loads data/postcodes.csv and data/suburbs.csv into SQLite. Runs as part of
 * `npm run ingest`, or on its own with `npm run load:postcodes`.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb } from "../src/lib/db";
import { csvRecords } from "../src/lib/csv";

const CSV_PATH = "data/postcodes.csv";
const SUBURBS_PATH = "data/suburbs.csv";

export function loadPostcodes(db: Database.Database) {
  const [header, ...lines] = fs.readFileSync(CSV_PATH, "utf8").trim().split("\n");
  if (header.trim() !== "postcode,electorate,state,share") throw new Error(`Unexpected header in ${CSV_PATH}`);
  const suburbs = csvRecords(fs.readFileSync(SUBURBS_PATH, "utf8"));

  const insert = db.prepare("INSERT INTO postcode_electorates (postcode, electorate, state, share) VALUES (?, ?, ?, ?)");
  const insertSuburb = db.prepare(
    "INSERT INTO suburb_electorates (locality, suburb, state, electorate, share) VALUES (?, ?, ?, ?, ?)",
  );
  db.transaction(() => {
    db.exec("DELETE FROM postcode_electorates; DELETE FROM suburb_electorates");
    for (const line of lines) {
      // Electorate names contain apostrophes and hyphens but never commas.
      const [postcode, electorate, state, share] = line.trim().split(",");
      insert.run(postcode, electorate, state, Number(share));
    }
    for (const s of suburbs) insertSuburb.run(s.locality, s.suburb, s.state, s.electorate, Number(s.share));
  })();
  console.log(`Postcodes: ${lines.length} postcode-electorate rows, ${suburbs.length} suburb-electorate rows`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadPostcodes(openWritableDb());
}
