import "server-only";
import fs from "node:fs";
import path from "node:path";
import { openWritableDb } from "@/lib/db";
import type { Candidate } from "@/lib/candidate-edit";

const FILE = path.resolve(/*turbopackIgnore: true*/ "data/vic/candidates.json");
export const PHOTO_DIR = path.resolve(/*turbopackIgnore: true*/ "public/candidates");

export function readCandidates(): Candidate[] {
  return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ FILE, "utf8"));
}

/** Writes the whole file in the refresh script's format, swapping it in only once it's complete, then updates the local database to match. */
export function saveCandidate(updated: Candidate) {
  const candidates = readCandidates().map((c) => (c.district === updated.district && c.name === updated.name ? updated : c));
  const temporary = `${FILE}.tmp`;
  fs.writeFileSync(/*turbopackIgnore: true*/ temporary, JSON.stringify(candidates, null, 1) + "\n");
  fs.renameSync(/*turbopackIgnore: true*/ temporary, /*turbopackIgnore: true*/ FILE);

  const db = openWritableDb();
  try {
    db.prepare("UPDATE state_candidates SET website = ?, bio = ?, sources = ?, reviewed = ?, photo = ? WHERE district = ? AND name = ?").run(
      updated.website,
      updated.bio,
      JSON.stringify(updated.sources),
      updated.reviewed ? 1 : 0,
      updated.photo ? JSON.stringify({ file: updated.photo.file, credit: updated.photo.credit }) : null,
      updated.district,
      updated.name,
    );
  } finally {
    db.close();
  }
}
