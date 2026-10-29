/**
 * Writes a compact, self-contained copy of the database for deployment to
 * data/publish/tracker.db. The working database uses WAL mode, which needs
 * writable -wal and -shm files beside it; a serverless host's filesystem is
 * read-only, so the published copy uses a rollback journal instead.
 *
 *   npx tsx scripts/publish-db.ts
 */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { DB_PATH } from "../src/lib/db";

const out = path.resolve("data/publish/tracker.db");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });

const src = new Database(DB_PATH, { readonly: true, fileMustExist: true });
src.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
src.close();

const db = new Database(out);
db.pragma("journal_mode = DELETE");
const check = db.pragma("integrity_check", { simple: true });
db.close();
if (check !== "ok") throw new Error(`Published database failed its integrity check: ${check}`);
console.log(`Published ${out} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
