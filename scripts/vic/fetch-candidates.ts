/**
 * Refreshes the announced candidates for the 2026 Victorian state election in
 * data/vic/candidates.json from the Tally Room's seat guides
 * (https://www.tallyroom.com.au/vic2026), which track preselections and
 * announcements and link each candidate's own page.
 *
 *   npx tsx scripts/vic/fetch-candidates.ts
 *
 * Merges rather than overwrites: researched bios, sources and review status are
 * kept. Candidates who drop off a guide are flagged, not deleted, so curated
 * work isn't lost. Once nominations close (12 noon, 9 November 2026) the VEC's
 * official list supersedes this.
 */
import fs from "node:fs";

const INDEX = "https://www.tallyroom.com.au/vic2026/alphavic2026";
const OUT = "data/vic/candidates.json";

export type Source = { label: string; url: string; accessed?: string };
export type Candidate = {
  district: string;
  name: string;
  party: string;
  status: "announced" | "nominated";
  website: string | null;
  /** Short factual bio in our own words; null until researched. */
  bio: string | null;
  /** Where each fact in the bio comes from. */
  sources: Source[];
  /** Set to true once a person has checked the bio against its sources. */
  reviewed: boolean;
  listed_by: Source;
  no_longer_listed?: boolean;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);
const key = (district: string, name: string) => `${district}|${name.toLowerCase().replace(/[^a-z]/g, "")}`;

function decode(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": "political-tracker/0.1 (civic data project)" } });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return res.text();
}

/** The <ul> after the "Candidates" anchor: "<li><a href=site>Name</a> (<strong>Party</strong>)</li>". */
function parseGuide(page: string) {
  const section = page.match(/<a id="candidates"><\/a>[\s\S]*?<ul>([\s\S]*?)<\/ul>/)?.[1];
  if (!section) return [];
  return [...section.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((li) => {
    const link = li[1].match(/<a href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/);
    const party = decode(li[1].match(/\(([\s\S]*)\)\s*$/)?.[1] ?? "") || "Independent";
    const name = decode(link ? link[2] : li[1].replace(/\([\s\S]*\)\s*$/, ""));
    return { name, party, website: link ? link[1] : null };
  });
}

async function main() {
  const index = await get(INDEX);
  const guides = [
    ...new Map(
      [...index.matchAll(/href="(https?:\/\/www\.tallyroom\.com\.au\/vic2026\/[a-z0-9-]+2026)"[^>]*>([^<]+)</g)].map((m) => [m[1], decode(m[2])]),
    ).entries(),
  ].filter(([url]) => !url.endsWith("/alphavic2026")); // the index links to itself
  if (guides.length !== 88) throw new Error(`Expected 88 seat guides, found ${guides.length}`);

  const existing: Candidate[] = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : [];
  if (existing.some((c) => c.status === "nominated")) {
    // Merging announcements back in would re-add people under the names they announced with.
    throw new Error(`${OUT} already has the VEC's official list. Re-run scripts/vic/import-nominations.ts with the VEC's latest list instead.`);
  }
  const byKey = new Map(existing.map((c) => [key(c.district, c.name), c]));
  const seen = new Set<string>();

  for (const [url, district] of guides) {
    const listed = parseGuide(await get(url));
    for (const c of listed) {
      const k = key(district, c.name);
      seen.add(k);
      const prev = byKey.get(k);
      byKey.set(k, {
        district,
        name: c.name,
        party: c.party,
        status: prev?.status ?? "announced",
        website: prev?.website ?? c.website,
        bio: prev?.bio ?? null,
        sources: prev?.sources ?? [],
        reviewed: prev?.reviewed ?? false,
        listed_by: { label: "Tally Room 2026 seat guide", url, accessed: today },
      });
    }
    console.log(`${district}: ${listed.length}`);
    await sleep(800);
  }

  for (const [k, c] of byKey) {
    if (!seen.has(k) && c.status === "announced") {
      c.no_longer_listed = true;
      console.warn(`No longer listed: ${c.name} (${c.district})`);
    } else delete c.no_longer_listed;
  }

  const out = [...byKey.values()].sort((a, b) => a.district.localeCompare(b.district) || a.name.localeCompare(b.name));
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
  console.log(`Wrote ${out.length} candidates to ${OUT}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
