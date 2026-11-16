/**
 * Fetches the list of how-to-vote cards registered with the VEC for each Legislative Assembly
 * district into data/vic/how-to-vote-cards.json: who registered each card, when, its number
 * and type, and the link to the VEC's copy. The cards themselves aren't downloaded: they
 * belong to the parties and candidates, and the VEC replaces them during registration.
 *
 *   npx tsx scripts/vic/fetch-htv-cards.ts                       # every district
 *   npx tsx scripts/vic/fetch-htv-cards.ts --district "Albert Park" --dry-run
 *
 * The VEC updates its list twice a day while cards are registered (10 to 20 November 2026).
 * A district whose tables can't be fetched or read keeps the cards from the last run.
 *
 * Then: npm run ingest:vic
 */
import fs from "node:fs";
import { HTV_CATEGORIES, parseHtvIndex, parseHtvTable, type HtvCard, type HtvCardsFile, type HtvCategory } from "../../src/lib/htv-cards";

const DIR = "data/vic";
const OUT = `${DIR}/how-to-vote-cards.json`;
const BASE = "https://www.vec.vic.gov.au";
const INDEX = `${BASE}/voting/2026-state-election/how-to-vote-cards`;
const TABLE = `${BASE}/api/sitecore/HtvcResults/GetTable`;

const read = <T>(f: string): T => JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": "political-tracker/0.1 (civic data project)" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return res.text();
}

async function main() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes("--dry-run");
  const di = argv.indexOf("--district");
  const only = di >= 0 ? argv[di + 1] : undefined;

  const election = read<{ id: string }>("election.json");
  const known = new Set(read<{ district: string }[]>("results.json").map((r) => r.district));
  const areas = parseHtvIndex(await get(INDEX)).filter((a) => !only || a.district === only);
  if (only && !areas.length) throw new Error(`"${only}" isn't on the VEC's how-to-vote cards page`);
  const unknown = areas.filter((a) => !known.has(a.district)).map((a) => a.district);
  if (unknown.length) throw new Error(`Districts we don't have: ${unknown.join(", ")}`);
  if (!only && areas.length !== known.size) console.warn(`The VEC lists ${areas.length} districts; we have ${known.size}.`);

  const previous = fs.existsSync(OUT) ? (JSON.parse(fs.readFileSync(OUT, "utf8")) as HtvCardsFile) : null;
  const kept = (district: string) => (previous?.election_id === election.id ? previous.cards.filter((c) => c.district === district) : []);
  const cards: HtvCard[] = [];
  const failed: string[] = [];

  for (const { district, areaId } of areas) {
    try {
      const found: HtvCard[] = [];
      for (const [category, key] of Object.entries(HTV_CATEGORIES) as [HtvCategory, string][]) {
        const url = `${TABLE}?${new URLSearchParams({ areaType: "district", areaItemId: areaId, category: key })}`;
        found.push(...parseHtvTable(await get(url), district, category, BASE));
        await sleep(250);
      }
      cards.push(...found);
      console.log(`${district}: ${found.length} cards`);
    } catch (err) {
      failed.push(district);
      cards.push(...kept(district));
      console.warn(`${district}: ${(err as Error).message}; kept ${kept(district).length} cards from the last run`);
    }
  }

  // Districts not fetched this time (with --district) keep what we had.
  const fetched = new Set(areas.map((a) => a.district));
  if (previous?.election_id === election.id) cards.push(...previous.cards.filter((c) => !fetched.has(c.district)));
  cards.sort((a, b) => a.district.localeCompare(b.district) || a.number - b.number);

  const districtsWithCards = new Set(cards.map((c) => c.district)).size;
  console.log(`\n${cards.length} cards in ${districtsWithCards} districts${failed.length ? `; failed: ${failed.join(", ")}` : ""}.`);
  if (dryRun) return console.log(`Dry run: ${OUT} not changed.`);
  const file: HtvCardsFile = { election_id: election.id, source: INDEX, fetched_at: new Date().toISOString(), cards };
  fs.writeFileSync(OUT, JSON.stringify(file, null, 1) + "\n");
  console.log(`Wrote ${OUT}. Next: npm run ingest:vic`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
