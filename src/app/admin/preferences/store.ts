import "server-only";
import fs from "node:fs";
import path from "node:path";
import { openWritableDb } from "@/lib/db";
import { isPublishable, type HtvPreference, type HtvPreferencesFile } from "@/lib/htv-preferences";

const FILE = path.resolve(/*turbopackIgnore: true*/ "data/vic/htv-preferences.json");

export function readPreferences(): HtvPreferencesFile | null {
  if (!fs.existsSync(/*turbopackIgnore: true*/ FILE)) return null;
  return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ FILE, "utf8"));
}

/** Rewrites the file with some cards changed, swapping it in only once it's complete. */
export function savePreferences(changed: HtvPreference[]) {
  const file = readPreferences();
  if (!file) throw new Error("data/vic/htv-preferences.json doesn't exist yet");
  const key = (p: HtvPreference) => `${p.district}|${p.number}`;
  const updates = new Map(changed.map((p) => [key(p), p]));
  const cards = file.cards.map((p) => updates.get(key(p)) ?? p);
  const temporary = `${FILE}.tmp`;
  fs.writeFileSync(/*turbopackIgnore: true*/ temporary, JSON.stringify({ ...file, cards }, null, 1) + "\n");
  fs.renameSync(/*turbopackIgnore: true*/ temporary, /*turbopackIgnore: true*/ FILE);

  // Updates the local database to match, so the district pages show the change straight away.
  const db = openWritableDb();
  try {
    const url = db.prepare("SELECT url FROM state_htv_cards WHERE election_id = ? AND district = ? AND number = ?");
    const remove = db.prepare("DELETE FROM state_htv_preferences WHERE election_id = ? AND district = ? AND number = ?");
    const insert = db.prepare("INSERT INTO state_htv_preferences (election_id, district, number, candidate, status, preferences) VALUES (?, ?, ?, ?, ?, ?)");
    db.transaction(() => {
      for (const p of changed) {
        remove.run(file.election_id, p.district, p.number);
        const current = (url.get(file.election_id, p.district, p.number) as { url: string } | undefined)?.url;
        if (isPublishable(p) && current === p.url) insert.run(file.election_id, p.district, p.number, p.candidate, p.status, JSON.stringify(p.order));
      }
    })();
  } finally {
    db.close();
  }
}
