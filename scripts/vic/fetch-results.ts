/**
 * Fetches Victorian Legislative Assembly results from the VEC website into
 * data/vic/results.json: the 2022 state election for every district, plus any
 * later by-election or supplementary election, which replaces 2022 as that
 * district's most recent contest.
 *
 *   npx tsx scripts/vic/fetch-results.ts
 *
 * Historical results don't change, so this only needs running once (or when a
 * new by-election is added to BY_ELECTIONS). The output is committed.
 */
import fs from "node:fs";

const VEC = "https://www.vec.vic.gov.au";
const RESULTS_2022 = `${VEC}/results/state-election-results/2022-state-election-results`;
const BY = `${VEC}/results/state-election-results/state-by-elections-timeline`;

/** Contests since the 2022 general election, from the VEC by-elections timeline. */
const BY_ELECTIONS = [
  { district: "Narracan", name: "2023 Narracan supplementary election", date: "2023-01-28", url: `${BY}/narracan-district-supplementary-election-results` },
  { district: "Warrandyte", name: "2023 Warrandyte by-election", date: "2023-08-26", url: `${BY}/warrandyte-district-by-election-results/results-by-district/warrandyte-district-results` },
  { district: "Mulgrave", name: "2023 Mulgrave by-election", date: "2023-11-18", url: `${BY}/mulgrave-district-by-election-results/results-by-district/mulgrave-district-by-election-results` },
  { district: "Prahran", name: "2025 Prahran by-election", date: "2025-02-08", url: `${BY}/prahran-district-results/results-by-district/prahran-district-results` },
  { district: "Werribee", name: "2025 Werribee by-election", date: "2025-02-08", url: `${BY}/werribee-district-results/results-by-district/werribee-district-results` },
  { district: "Nepean", name: "2026 Nepean by-election", date: "2026-05-02", url: `${BY}/nepean-by-election-results/results-by-district/nepean-district-results` },
];

export type ResultCandidate = { name: string; party: string; votes: number; pct: number };
export type Contest = {
  district: string;
  contest: string;
  date: string;
  source_url: string;
  first_preferences: ResultCandidate[];
  /** Counts after preferences. Two rows = two-candidate preferred; more = winner passed 50% earlier. */
  after_preferences: ResultCandidate[];
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": "political-tracker/0.1 (civic data project)" } });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return res.text();
}

function decode(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function tables(page: string): string[][][] {
  return [...page.matchAll(/<table[\s\S]*?<\/table>/g)].map((t) =>
    [...t[0].matchAll(/<tr[\s\S]*?<\/tr>/g)].map((r) => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => decode(c[1]))),
  );
}

function candidates(rows: string[][]): ResultCandidate[] {
  return rows
    .slice(1)
    .filter((r) => r.length >= 4 && /^\d/.test(r[2]))
    .map(([name, party, votes, pct]) => ({
      name,
      party: party || "Independent",
      votes: Number(votes.replace(/,/g, "")),
      pct: Number(pct.replace("%", "")),
    }))
    .sort((a, b) => b.votes - a.votes);
}

async function contest(district: string, name: string, date: string, url: string): Promise<Contest> {
  const [first, after] = tables(await get(url));
  if (!first || !after) throw new Error(`Unexpected page layout for ${district}: ${url}`);
  return { district, contest: name, date, source_url: url, first_preferences: candidates(first), after_preferences: candidates(after) };
}

async function main() {
  const index = await get(RESULTS_2022);
  const links = [...new Set([...index.matchAll(/href="(\/results\/state-election-results\/2022-state-election-results\/results-by-district\/[a-z-]+-district-results)"/g)].map((m) => m[1]))];
  // 87 of the 88 districts: Narracan's 2022 election failed and is covered by BY_ELECTIONS.
  if (links.length !== 87) throw new Error(`Expected 87 district links, found ${links.length}`);

  const out: Contest[] = [];
  for (const path of links) {
    const page = await get(VEC + path);
    // District name from the heading, e.g. "Albert Park District results" (some <title>s have typos).
    const district = decode(page.match(/<h1[^>]*>([^<]+?) District results/i)?.[1] ?? "");
    const [first, after] = tables(page);
    if (!district) throw new Error(`No district name on ${path}`);
    if (first && after) {
      out.push({
        district,
        contest: "2022 state election",
        date: "2022-11-26",
        source_url: VEC + path,
        first_preferences: candidates(first),
        after_preferences: candidates(after),
      });
    }
    console.log(`${district}: ${first ? "ok" : "no results table"}`);
    await sleep(800);
  }

  for (const b of BY_ELECTIONS) {
    out.push(await contest(b.district, b.name, b.date, b.url));
    console.log(`${b.name}: ok`);
    await sleep(800);
  }

  fs.mkdirSync("data/vic", { recursive: true });
  fs.writeFileSync("data/vic/results.json", JSON.stringify(out, null, 1) + "\n");
  console.log(`Wrote ${out.length} contests to data/vic/results.json`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
