/**
 * Proposes Wikipedia articles for the biggest donors, for a person to check
 * before adding them to data/donor-wikipedia.json. Never writes that file:
 * a wrong match would put a stranger's biography under a real donor.
 *
 *   npx tsx scripts/donors/propose-wikipedia.ts [count]
 *
 * Prints, for each unmapped donor: the top search hit, its short description,
 * and the start of its summary.
 */
import fs from "node:fs";
import { openWritableDb } from "../../src/lib/db";

const API = "https://en.wikipedia.org/w/api.php";
const HEADERS = { "User-Agent": "political-tracker/0.1 (https://political-tracker.com; donor summaries)" };
const count = Number(process.argv[2] ?? 80);

const mapped = new Set(
  Object.keys((JSON.parse(fs.readFileSync("data/donor-wikipedia.json", "utf8")) as { donors: Record<string, unknown> }).donors),
);
const db = openWritableDb();
const donors = db
  .prepare(
    `SELECT donor_key, (SELECT donor FROM annual_donations b WHERE b.donor_key = a.donor_key GROUP BY donor ORDER BY SUM(value) DESC LIMIT 1) AS name,
       SUM(value) AS value FROM annual_donations a GROUP BY donor_key ORDER BY value DESC LIMIT ?`,
  )
  .all(count) as { donor_key: string; name: string; value: number }[];

for (const d of donors.filter((d) => !mapped.has(d.donor_key))) {
  const params = new URLSearchParams({ action: "query", list: "search", srsearch: d.name, srlimit: "1", format: "json" });
  const hit = ((await (await fetch(`${API}?${params}`, { headers: HEADERS })).json()) as { query: { search: { title: string }[] } }).query
    .search[0];
  let summary = "";
  if (hit) {
    const s = (await (
      await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`, { headers: HEADERS })
    ).json()) as { description?: string; extract?: string };
    summary = `${s.description ?? "(no description)"} | ${(s.extract ?? "").slice(0, 160)}`;
  }
  console.log(`${Math.round(d.value / 1000)}k\t${d.donor_key}\t${d.name}\n\t-> ${hit?.title ?? "(no result)"}\n\t   ${summary}`);
}
