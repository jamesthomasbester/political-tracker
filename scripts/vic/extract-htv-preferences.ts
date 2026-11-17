/**
 * Reads the lower-house preference order from each registered how-to-vote card into
 * data/vic/htv-preferences.json. Cards are downloaded to data/cache/htv/ (not committed: they
 * belong to the parties and candidates) and read with poppler's pdftotext.
 *
 *   npx tsx scripts/vic/extract-htv-preferences.ts                  # every card
 *   npx tsx scripts/vic/extract-htv-preferences.ts --district Eureka
 *
 * Needs `pdftotext` (poppler-utils). Run after scripts/vic/fetch-htv-cards.ts.
 *
 * Orders are published only once reviewed. A card read before keeps its review (and any order
 * entered by hand) while its URL is unchanged; a replaced card is read again, unreviewed.
 * Cards that can't be read as text are listed for reading by hand: enter the order in the
 * JSON with "method": "manual" and "status": "complete".
 *
 * Then: npm run ingest:vic
 */
import fs from "node:fs";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { matchCards, type HtvCardsFile } from "../../src/lib/htv-cards";
import sharp from "sharp";
import { inkVisible, parseBbox, readPreferences, type HtvPreference, type HtvPreferencesFile, type Reading } from "../../src/lib/htv-preferences";

const DIR = "data/vic";
const OUT = `${DIR}/htv-preferences.json`;
const CACHE = "data/cache/htv";
const read = <T>(f: string): T => JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pdf(url: string): Promise<string> {
  const file = `${CACHE}/${crypto.createHash("sha1").update(url).digest("hex")}.pdf`;
  if (fs.existsSync(file)) return file;
  const res = await fetch(url, { headers: { "User-Agent": "political-tracker/0.1 (civic data project)" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.subarray(0, 5).toString() !== "%PDF-") throw new Error(`${url} isn't a PDF`);
  fs.writeFileSync(file, body);
  await sleep(250);
  return file;
}

/** Renders a page of a cached card once, at twice the PDF's 72 points per inch. */
const SCALE = 2;
function pagePng(file: string, page: number): string {
  const png = `${file.replace(/\.pdf$/, "")}-p${page + 1}.png`;
  if (!fs.existsSync(png)) {
    const stem = png.replace(/\.png$/, "");
    execFileSync("pdftoppm", ["-f", String(page + 1), "-l", String(page + 1), "-r", String(72 * SCALE), "-png", "-singlefile", file, stem]);
  }
  return png;
}

/** The numbers an order was read from that can't be seen on the printed card. */
async function hiddenNumbers(file: string, used: Reading["used"]): Promise<string[]> {
  const hidden: string[] = [];
  for (const { page, word } of used) {
    const png = pagePng(file, page);
    const { width, height } = await sharp(png).metadata();
    const left = Math.max(0, Math.floor(word.x0 * SCALE));
    const top = Math.max(0, Math.floor(word.y0 * SCALE));
    const box = { left, top, width: Math.max(1, Math.min(width! - left, Math.ceil((word.x1 - word.x0) * SCALE))), height: Math.max(1, Math.min(height! - top, Math.ceil((word.y1 - word.y0) * SCALE))) };
    const pixels = await sharp(png).extract(box).greyscale().raw().toBuffer();
    if (!inkVisible(pixels)) hidden.push(word.text);
  }
  return hidden;
}

async function main() {
  const argv = process.argv.slice(2);
  const di = argv.indexOf("--district");
  const only = di >= 0 ? argv[di + 1] : undefined;

  const election = read<{ id: string }>("election.json");
  const htv = read<HtvCardsFile>("how-to-vote-cards.json");
  if (htv.election_id !== election.id) throw new Error("how-to-vote-cards.json is for another election");
  const candidates = read<{ district: string; name: string; party: string; status: string; ballot_position: number | null }[]>("candidates.json").filter(
    (c) => c.status === "nominated",
  );
  const previous = fs.existsSync(OUT) ? (JSON.parse(fs.readFileSync(OUT, "utf8")) as HtvPreferencesFile) : null;
  const before = new Map((previous?.election_id === election.id ? previous.cards : []).map((p) => [`${p.district}|${p.number}`, p]));
  fs.mkdirSync(CACHE, { recursive: true });

  const out: HtvPreference[] = [];
  const failed: string[] = [];
  const districts = [...new Set(htv.cards.map((c) => c.district))].filter((d) => !only || d === only);
  if (only && !districts.length) throw new Error(`No cards for "${only}"`);
  for (const district of districts) {
    const ballot = candidates.filter((c) => c.district === district).sort((a, b) => (a.ballot_position ?? 99) - (b.ballot_position ?? 99));
    const names = ballot.map((c) => c.name);
    const cards = htv.cards.filter((c) => c.district === district);
    const owner = new Map<number, string>();
    for (const { candidate, cards: theirs } of matchCards(ballot, cards).byCandidate) for (const c of theirs) owner.set(c.number, candidate.name);

    for (const card of cards) {
      const kept = before.get(`${district}|${card.number}`);
      // A card read by hand, or reviewed, stays as it is until the VEC replaces it.
      if (kept && kept.url === card.url && (kept.method === "manual" || kept.reviewed)) {
        out.push({ ...kept, candidate: owner.get(card.number) ?? null });
        continue;
      }
      try {
        const file = await pdf(card.url);
        const xml = execFileSync("pdftotext", ["-bbox", file, "-"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
        const reading = readPreferences(parseBbox(xml), names);
        if (reading.order) {
          const hidden = await hiddenNumbers(file, reading.used);
          if (hidden.length) {
            reading.issues.push(`${hidden.length} of the numbers in the PDF's text can't be seen on the card (${hidden.join(", ")}): read it by hand`);
            Object.assign(reading, { status: "partial", order: null });
          }
        }
        const candidate = owner.get(card.number) ?? null;
        if (reading.order && candidate && reading.order[0] !== candidate) {
          reading.issues.push(`The card's 1 goes to ${reading.order[0]}, not ${candidate}, whose card it is`);
        }
        out.push({ district, number: card.number, url: card.url, candidate, status: reading.status, order: reading.order, issues: reading.issues, method: "text", reviewed: false });
      } catch (err) {
        failed.push(`${district} card ${card.number}: ${(err as Error).message}`);
        if (kept) out.push(kept);
      }
    }
    process.stdout.write(".");
  }
  console.log();

  // Districts not read this time (with --district) keep what we had.
  out.push(...[...before.values()].filter((p) => !districts.includes(p.district)));
  out.sort((a, b) => a.district.localeCompare(b.district) || a.number - b.number);

  const count = (s: string) => out.filter((p) => p.status === s).length;
  console.log(
    `${out.length} cards: ${count("complete")} complete, ${count("first-only")} first preference only, ${count("partial")} partial, ` +
      `${count("unreadable")} with numbers as images, ${count("not-on-card")} without this district's candidates. ` +
      `${out.filter((p) => p.issues.length && p.order).length} complete orders have something to check. ${out.filter((p) => p.reviewed).length} reviewed.`,
  );
  if (failed.length) console.warn(`Failed:\n  ${failed.join("\n  ")}`);
  const file: HtvPreferencesFile = { election_id: election.id, read_at: new Date().toISOString(), cards: out };
  fs.writeFileSync(OUT, JSON.stringify(file, null, 1) + "\n");
  console.log(`Wrote ${OUT}. Next: npm run ingest:vic`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
