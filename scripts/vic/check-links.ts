/**
 * Checks every candidate website in data/vic/candidates.json. Links that are
 * gone (404/410) are cleared so the site doesn't send readers to dead pages;
 * each one is printed, since a removed page can mean a candidacy changed.
 *
 *   npx tsx scripts/vic/check-links.ts
 */
import fs from "node:fs";

const FILE = "data/vic/candidates.json";
const candidates = JSON.parse(fs.readFileSync(FILE, "utf8")) as { district: string; name: string; website: string | null }[];

async function status(url: string): Promise<number> {
  try {
    const res = await fetch(url, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (political-tracker link check)" }, signal: AbortSignal.timeout(15_000) });
    return res.status;
  } catch {
    return 0; // network error or timeout: inconclusive, keep the link
  }
}

const checks = candidates.filter((c) => c.website && !c.website.includes("facebook.com"));
let gone = 0;
// A few at a time, so no single site gets hammered.
for (let i = 0; i < checks.length; i += 6) {
  await Promise.all(
    checks.slice(i, i + 6).map(async (c) => {
      const s = await status(c.website!);
      if (s === 404 || s === 410) {
        console.log(`gone (${s}): ${c.name}, ${c.district}: ${c.website}`);
        c.website = null;
        gone++;
      }
    }),
  );
}
fs.writeFileSync(FILE, JSON.stringify(candidates, null, 1) + "\n");
console.log(`Checked ${checks.length} links; cleared ${gone}.`);
