/**
 * Fetches Wikipedia summaries for the donors matched by hand in
 * data/donor-wikipedia.json. Runs as part of `npm run ingest`, or alone with
 * `npm run ingest:donor-summaries`.
 *
 * A summary is skipped, keeping the previous one if any, when the article has
 * become a disambiguation page or now redirects to a different title: either
 * means the reviewed match may no longer hold.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb, setMeta } from "../src/lib/db";

const HEADERS = { "User-Agent": "political-tracker/0.1 (https://political-tracker.com; donor summaries)" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Summary = { type: string; titles: { canonical: string }; description?: string; extract: string; content_urls: { desktop: { page: string } } };

async function fetchSummary(title: string): Promise<Summary | null> {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}?redirect=false`;
  for (let attempt = 0; attempt < 4; attempt++) {
    // A network failure skips this article rather than failing the whole nightly ingest.
    const res = await fetch(url, { headers: HEADERS }).catch(() => null);
    if (!res) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (!res.ok) return null; // includes 3xx: a redirect, so the title no longer names this article
    return (await res.json()) as Summary;
  }
  return null;
}

export async function ingestDonorSummaries(db: Database.Database) {
  setMeta(db, "donor_summaries_attempted_at", new Date().toISOString());
  const { donors } = JSON.parse(fs.readFileSync("data/donor-wikipedia.json", "utf8")) as { donors: Record<string, { title: string }> };
  const titles = [...new Set(Object.values(donors).map((d) => d.title))];

  const fetched = new Map<string, Summary>();
  const skipped: string[] = [];
  for (const title of titles) {
    const s = await fetchSummary(title);
    const canonical = s?.titles.canonical.replace(/_/g, " ");
    if (!s || s.type !== "standard" || canonical !== title || !s.extract) skipped.push(`${title} (${!s ? "not found or redirected" : s.type !== "standard" ? s.type : canonical !== title ? `now ${canonical}` : "empty"})`);
    else fetched.set(title, s);
    await sleep(150); // be polite to the API
  }

  const upsert = db.prepare(
    `INSERT OR REPLACE INTO donor_summaries (donor_key, title, description, extract, url, fetched_at) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const now = new Date().toISOString();
  db.transaction(() => {
    // Keys removed from the mapping lose their summary; failed fetches keep the last good one.
    const keys = Object.keys(donors);
    db.prepare(`DELETE FROM donor_summaries WHERE donor_key NOT IN (${keys.map(() => "?").join(",")})`).run(...keys);
    for (const [key, { title }] of Object.entries(donors)) {
      const s = fetched.get(title);
      if (s) upsert.run(key, title, s.description ?? null, s.extract, s.content_urls.desktop.page, now);
    }
  })();

  setMeta(db, "donor_summaries_updated_at", now);
  console.log(`Donor summaries: ${fetched.size} of ${titles.length} Wikipedia articles fetched for ${Object.keys(donors).length} donor names`);
  if (skipped.length) console.warn(`  Skipped, check the mapping: ${skipped.join("; ")}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await ingestDonorSummaries(openWritableDb());
}
