/**
 * Loads data/postcodes.csv into SQLite. Runs as part of `npm run ingest`,
 * or on its own with `npm run load:postcodes`.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb } from "../src/lib/db";

const CSV_PATH = "data/postcodes.csv";

export function loadPostcodes(db: Database.Database) {
  const [header, ...lines] = fs.readFileSync(CSV_PATH, "utf8").trim().split("\n");
  if (header.trim() !== "postcode,electorate,state,share") throw new Error(`Unexpected header in ${CSV_PATH}`);

  const insert = db.prepare("INSERT INTO postcode_electorates (postcode, electorate, state, share) VALUES (?, ?, ?, ?)");
  db.transaction(() => {
    db.exec("DELETE FROM postcode_electorates");
    for (const line of lines) {
      // Electorate names contain apostrophes and hyphens but never commas.
      const [postcode, electorate, state, share] = line.trim().split(",");
      insert.run(postcode, electorate, state, Number(share));
    }
  })();
  console.log(`Postcodes: ${lines.length} postcode-electorate rows`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadPostcodes(openWritableDb());
}
