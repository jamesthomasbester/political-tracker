/**
 * Photos for members from Wikimedia Commons. Wikidata links each
 * parliamentarian's official APH ID (property P10020) to their image (P18);
 * only openly licensed images are used, each with its author and licence.
 * Thumbnails are saved to public/photos/ (gitignored) so pages don't depend
 * on Wikimedia's servers.
 *
 *   npm run ingest:photos
 *
 * Run after `npm run ingest:service`, which records each person's APH ID.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type Database from "better-sqlite3";
import { openWritableDb, setMeta } from "../src/lib/db";
import { allowedLicense, plainText } from "../src/lib/photos";

const UA = "political-tracker/0.1 (non-commercial civic data project)";
const DIR = path.resolve("public/photos");
const THUMB_WIDTH = 330; // a standard Wikimedia thumbnail step
const GAP_MS = 1000; // Wikimedia rate-limits image downloads

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET with retries on network errors and 429/5xx, backing off each time. */
async function get(url: string, accept = "*/*", tries = 4): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept } });
      if (res.ok || attempt >= tries || !(res.status === 429 || res.status >= 500)) return res;
      // Wait as long as the server asks, if it says.
      const retryAfter = Number(res.headers.get("retry-after"));
      if (retryAfter > 0) {
        await sleep(Math.min(retryAfter, 120) * 1000);
        continue;
      }
    } catch (err) {
      if (attempt >= tries) throw err;
    }
    await sleep(2000 * 2 ** attempt);
  }
}

async function json<T>(url: string): Promise<T> {
  const res = await get(url, "application/json");
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return (await res.json()) as T;
}

/** APH ID → Commons file name, for everyone on Wikidata with both. */
async function wikidataImages(): Promise<Map<string, string>> {
  const query = "SELECT ?aph ?img WHERE { ?item wdt:P10020 ?aph ; wdt:P18 ?img . }";
  const data = await json<{ results: { bindings: { aph: { value: string }; img: { value: string } }[] } }>(
    `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`,
  );
  const out = new Map<string, string>();
  for (const b of data.results.bindings) {
    const aph = b.aph.value.toUpperCase();
    // Several images: keep the first, so a re-run picks the same one.
    if (!out.has(aph)) out.set(aph, decodeURIComponent(b.img.value.split("/").pop()!));
  }
  return out;
}

type ImageInfo = {
  thumburl: string;
  descriptionurl: string;
  extmetadata: Record<string, { value: string } | undefined>;
};

async function commonsInfo(files: string[]): Promise<Map<string, ImageInfo>> {
  const out = new Map<string, ImageInfo>();
  for (let i = 0; i < files.length; i += 50) {
    const titles = files.slice(i, i + 50).map((f) => `File:${f}`);
    const params = new URLSearchParams({
      action: "query",
      titles: titles.join("|"),
      prop: "imageinfo",
      iiprop: "url|extmetadata",
      iiurlwidth: String(THUMB_WIDTH),
      format: "json",
      formatversion: "2",
    });
    const data = await json<{ query: { normalized?: { from: string; to: string }[]; pages: { title: string; imageinfo?: ImageInfo[] }[] } }>(
      `https://commons.wikimedia.org/w/api.php?${params}`,
    );
    const back = new Map((data.query.normalized ?? []).map((n) => [n.to, n.from]));
    for (const p of data.query.pages) {
      if (p.imageinfo?.[0]) out.set((back.get(p.title) ?? p.title).replace(/^File:/, ""), p.imageinfo[0]);
    }
    await sleep(GAP_MS);
  }
  return out;
}

export async function ingestPhotos(db: Database.Database) {
  setMeta(db, "photos_attempted_at", new Date().toISOString());
  const people = db.prepare("SELECT person_id, aph_id FROM person_aph_ids").all() as { person_id: number; aph_id: string }[];
  const images = await wikidataImages();
  const wanted = people.filter((p) => images.has(p.aph_id));
  const info = await commonsInfo([...new Set(wanted.map((p) => images.get(p.aph_id)!))]);
  const previous = new Map(
    (db.prepare("SELECT person_id, source_url, file FROM person_photos").all() as { person_id: number; source_url: string; file: string }[]).map(
      (r) => [r.person_id, r],
    ),
  );

  fs.mkdirSync(DIR, { recursive: true });
  const rows: { person_id: number; file: string; source_url: string; artist: string | null; credit: string | null; license: string; license_url: string | null }[] = [];
  const refused: string[] = [];
  for (const p of wanted) {
    const meta = info.get(images.get(p.aph_id)!);
    if (!meta) continue;
    const license = plainText(meta.extmetadata.LicenseShortName?.value ?? "");
    if (!allowedLicense(license)) {
      refused.push(`${p.person_id} (${license || "no licence"})`);
      continue;
    }
    const ext = path.extname(new URL(meta.thumburl).pathname).toLowerCase() || ".jpg";
    const file = `/photos/${p.person_id}${ext}`;
    const prev = previous.get(p.person_id);
    // Download only new or changed images (a file already on disk with no record is from an interrupted run).
    const local = path.join(DIR, path.basename(file));
    const unchanged = prev ? prev.source_url === meta.descriptionurl && prev.file === file : true;
    if (!(unchanged && fs.existsSync(local))) {
      try {
        const res = await get(meta.thumburl, "image/*");
        if (!res.ok) throw new Error(String(res.status));
        fs.writeFileSync(local, Buffer.from(await res.arrayBuffer()));
      } catch (err) {
        refused.push(`${p.person_id} (download failed: ${err instanceof Error ? err.message : err})`);
        continue;
      }
      await sleep(GAP_MS);
    }
    rows.push({
      person_id: p.person_id,
      file,
      source_url: meta.descriptionurl,
      artist: plainText(meta.extmetadata.Artist?.value ?? "") || null,
      credit: plainText(meta.extmetadata.Credit?.value ?? "") || null,
      license,
      license_url: meta.extmetadata.LicenseUrl?.value ?? null,
    });
  }

  const insert = db.prepare(
    `INSERT INTO person_photos (person_id, file, source_url, artist, credit, license, license_url)
     VALUES (@person_id, @file, @source_url, @artist, @credit, @license, @license_url)`,
  );
  db.transaction(() => {
    db.exec("DELETE FROM person_photos");
    for (const r of rows) insert.run(r);
  })();
  // Remove images no longer in use (a changed or withdrawn photo).
  const keep = new Set(rows.map((r) => path.basename(r.file)));
  for (const f of fs.readdirSync(DIR)) if (!keep.has(f)) fs.unlinkSync(path.join(DIR, f));

  setMeta(db, "photos_updated_at", new Date().toISOString());
  console.log(`Photos: ${rows.length} of ${people.length} people`);
  if (refused.length) console.log(`  not used: ${refused.join("; ")}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  ingestPhotos(openWritableDb()).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
