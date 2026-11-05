/**
 * Imports the VEC's official Legislative Assembly candidate list (published after
 * nominations close at 12 noon on 9 November 2026 and the ballot draws that follow)
 * into data/vic/candidates.json.
 *
 *   npx tsx scripts/vic/import-nominations.ts <file.csv | https://…csv> [--source <url>] [--dry-run] [--partial]
 *
 * The input is a CSV with a header row: one row per candidate, with the district,
 * ballot position, name ("SURNAME, Given" or separate surname and given-name
 * columns) and party. Common header spellings are recognised; anything else
 * stops the import and lists the file's columns. If the VEC publishes a
 * spreadsheet, save it as CSV first; if it publishes only web pages, paste each
 * district's list into a sheet with those four columns.
 *
 * Announced candidates are matched by name within their district and keep their
 * profiles; the official name, party and ballot position replace what we had.
 * Anyone announced who didn't nominate is flagged no_longer_listed, not deleted.
 * Run with --dry-run first and check the report, especially the name matches.
 *
 *   --source   The page readers should be sent to for the official list
 *              (default: the input URL, or official_candidates_source in election.json)
 *   --dry-run  Report what would change without writing
 *   --partial  Allow districts to be missing (they keep their announced candidates)
 *
 * Then: npm run ingest:vic
 */
import fs from "node:fs";
import { csvRecords } from "../../src/lib/csv";
import { mergeNominations, parseNominations, type CandidateRecord } from "../../src/lib/nominations";

const DIR = "data/vic";
const OUT = `${DIR}/candidates.json`;
const read = <T>(f: string): T => JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8"));

function args(argv: string[]) {
  const flags = new Set(argv.filter((a) => a === "--dry-run" || a === "--partial"));
  const si = argv.indexOf("--source");
  const source = si >= 0 ? argv[si + 1] : undefined;
  const input = argv.find((a, i) => !a.startsWith("--") && argv[i - 1] !== "--source");
  if (!input || (si >= 0 && !source)) {
    console.error("usage: npx tsx scripts/vic/import-nominations.ts <file.csv | url> [--source <url>] [--dry-run] [--partial]");
    process.exit(2);
  }
  return { input, source, dryRun: flags.has("--dry-run"), partial: flags.has("--partial") };
}

async function load(input: string): Promise<string> {
  if (/^https?:\/\//.test(input)) {
    const res = await fetch(input, { headers: { "User-Agent": "political-tracker/0.1 (civic data project)" } });
    if (!res.ok) throw new Error(`GET ${input} failed: ${res.status}`);
    return res.text();
  }
  if (/\.xlsx?$/i.test(input)) throw new Error(`${input} is a spreadsheet: save it as CSV and import that.`);
  return fs.readFileSync(input, "utf8");
}

async function main() {
  const { input, source, dryRun, partial } = args(process.argv.slice(2));
  const election = read<{ official_candidates_source: string }>("election.json");
  const districts = [...new Set(read<{ district: string }[]>("results.json").map((r) => r.district))].sort();
  const members = read<{ members: { district: string; name: string; party: string }[] }>("members.json").members;
  const existing = read<CandidateRecord[]>("candidates.json");

  const nominations = parseNominations(csvRecords(await load(input)), districts, { partial });
  const today = new Date().toISOString().slice(0, 10);
  const listedBy = {
    label: "VEC official candidate list",
    url: source ?? (/^https?:\/\//.test(input) ? input : election.official_candidates_source),
    accessed: today,
  };
  const { candidates, report } = mergeNominations(existing, nominations, listedBy);

  const covered = new Set(nominations.map((n) => n.district));
  console.log(`Official list: ${report.nominated} candidates in ${covered.size} of ${districts.length} districts.`);
  console.log(`  Matched to announced candidates: ${report.nominated - report.added.length} · new: ${report.added.length} · announced but not nominated: ${report.notNominated.length}`);

  const fuzzy = report.renamed.filter((r) => r.how !== "name");
  if (fuzzy.length) {
    console.log(`\nCheck these matches (not an exact name match; the profile carries over):`);
    for (const r of fuzzy) console.log(`  ${r.district}: "${r.from}" -> "${r.to}" (by ${r.how})`);
  }
  if (report.added.length) {
    console.log(`\nNew to us (no profile yet):`);
    for (const n of report.added) console.log(`  ${n.district} #${n.position}: ${n.name} (${n.party})`);
  }
  if (report.notNominated.length) {
    console.log(`\nAnnounced but not on the official list (kept, flagged no_longer_listed):`);
    for (const c of report.notNominated) console.log(`  ${c.district}: ${c.name} (${c.party})${c.bio ? " · has a profile" : ""}`);
  }
  // Sitting members are the absences readers notice most.
  const surname = (name: string) => (name.trim().split(/\s+/).pop() ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const nominatedIn = (district: string, name: string) =>
    candidates.some((c) => c.district === district && c.status === "nominated" && !c.no_longer_listed && surname(c.name) === surname(name));
  const sittingAbsent = members.filter((m) => covered.has(m.district) && !nominatedIn(m.district, m.name));
  if (sittingAbsent.length) {
    console.log(`\nSitting members not on the official list for their district (${sittingAbsent.length}):`);
    for (const m of sittingAbsent) console.log(`  ${m.district}: ${m.name} (${m.party})`);
  }

  if (dryRun) {
    console.log(`\nDry run: ${OUT} not changed.`);
    return;
  }
  fs.writeFileSync(OUT, JSON.stringify(candidates, null, 1) + "\n");
  console.log(`\nWrote ${candidates.length} records to ${OUT}. Next: npm run ingest:vic`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
