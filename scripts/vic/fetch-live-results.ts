/**
 * Fetches the VEC's results for each district of the 2026 Victorian state election
 * into data/vic/live-results.json, for the results pages on election night and
 * through the count.
 *
 *   npx tsx scripts/vic/fetch-live-results.ts                       # every district
 *   npx tsx scripts/vic/fetch-live-results.ts --district "Albert Park" --dry-run
 *
 * The district page address comes from results.district_url in election.json, with
 * {slug} standing for the district ("albert-park"). Check it against the VEC's site
 * on the night before relying on it.
 *
 * A district whose page can't be fetched or read keeps its figures from the last
 * run, so a hiccup mid-count never blanks a result. While results.status is
 * "counting", `npm run ingest` runs this first (see maybeRefreshLiveResults).
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { slugify } from "../../src/lib/format";
import { parseVecDistrict, type VecDistrictResult } from "../../src/lib/vec-results";

const DIR = "data/vic";
export const LIVE_RESULTS = `${DIR}/live-results.json`;
/** A copy in data/cache, which the nightly ingest keeps in S3 between runs, so each run builds on the last. */
const CACHE_COPY = "data/cache/vic-live-results.json";

export type LiveResult = VecDistrictResult & { source_url: string; fetched_at: string };
export type LiveResultsFile = { election_id: string; fetched_at: string; results: LiveResult[] };
type ResultsConfig = { status: string; district_url: string };

const read = <T>(f: string): T => JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<{ status: number; text: string }> {
  const res = await fetch(url, { headers: { "User-Agent": "political-tracker/0.1 (civic data project)" }, signal: AbortSignal.timeout(30_000) });
  return { status: res.status, text: res.status === 200 ? await res.text() : "" };
}

export async function fetchLiveResults({ only, dryRun = false, log = console.log }: { only?: string; dryRun?: boolean; log?: (s: string) => void } = {}) {
  const election = read<{ id: string; results: ResultsConfig }>("election.json");
  if (!election.results?.district_url?.includes("{slug}")) throw new Error("election.json results.district_url needs a {slug} placeholder");
  const districts = [...new Set(read<{ district: string }[]>("results.json").map((r) => r.district))].sort().filter((d) => !only || d === only);
  if (only && !districts.length) throw new Error(`Unknown district "${only}"`);

  // The newest earlier fetch: the committed file, or the cached copy from the last ingest run.
  const previous = [LIVE_RESULTS, CACHE_COPY]
    .filter((f) => fs.existsSync(f))
    .map((f) => JSON.parse(fs.readFileSync(f, "utf8")) as LiveResultsFile)
    .filter((f) => f.election_id === election.id)
    .sort((a, b) => b.fetched_at.localeCompare(a.fetched_at))[0];
  const kept = new Map((previous?.results ?? []).map((r) => [r.district, r]));
  const now = new Date().toISOString();
  const report = { fetched: 0, notYet: [] as string[], failed: [] as string[] };

  for (const district of districts) {
    const url = election.results.district_url.replace("{slug}", slugify(district));
    try {
      const page = await get(url);
      if (page.status === 404) {
        report.notYet.push(district);
      } else if (page.status !== 200) {
        throw new Error(`HTTP ${page.status}`);
      } else {
        const parsed = parseVecDistrict(page.text);
        if (parsed.district !== district) throw new Error(`page is for ${parsed.district}`);
        // When the winner passes 50% early, the finished page drops the two-candidate count for a
        // distribution of three or more; keep the last two-candidate figures seen during the count.
        const last = kept.get(district);
        if (!parsed.two_candidate_preferred.length && parsed.after_preferences.length !== 2 && last?.two_candidate_preferred.length) {
          parsed.two_candidate_preferred = last.two_candidate_preferred;
        }
        kept.set(district, { ...parsed, source_url: url, fetched_at: now });
        report.fetched++;
        if (only) log(JSON.stringify(kept.get(district), null, 1));
      }
    } catch (err) {
      report.failed.push(`${district} (${err instanceof Error ? err.message : err})`);
    }
    if (districts.length > 1) await sleep(500); // be gentle with the VEC on its busiest night
  }

  log(`VEC results: ${report.fetched} districts read; ${report.notYet.length} not published yet; ${report.failed.length} failed.`);
  if (report.failed.length) log(`  Failed (keeping their last figures): ${report.failed.join("; ")}`);
  if (dryRun || only) return report;

  const out: LiveResultsFile = { election_id: election.id, fetched_at: now, results: [...kept.values()].sort((a, b) => a.district.localeCompare(b.district)) };
  fs.writeFileSync(LIVE_RESULTS, JSON.stringify(out, null, 1) + "\n");
  fs.mkdirSync("data/cache", { recursive: true });
  fs.writeFileSync(CACHE_COPY, JSON.stringify(out) + "\n");
  log(`Wrote ${out.results.length} districts to ${LIVE_RESULTS}`);
  return report;
}

/** For `npm run ingest`: refresh from the VEC while the count is on; never fail the ingest over it. */
export async function maybeRefreshLiveResults() {
  const status = read<{ results?: ResultsConfig }>("election.json").results?.status;
  if (status !== "counting") return;
  try {
    await fetchLiveResults();
  } catch (err) {
    console.warn(`VEC results not refreshed (${err instanceof Error ? err.message : err}); using the last fetched figures.`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const di = argv.indexOf("--district");
  fetchLiveResults({ only: di >= 0 ? argv[di + 1] : undefined, dryRun: argv.includes("--dry-run") }).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
