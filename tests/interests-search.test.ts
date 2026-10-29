import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { applySchema } from "../src/lib/db";
import { searchInterestsPage } from "../src/lib/interests-search";

/** 3 members; 130 statement items and 20 notified changes, 7 of them mentioning Qantas. */
function fixture() {
  const db = new Database(":memory:");
  applySchema(db);
  const person = db.prepare("INSERT INTO people (id, first_name, last_name, electorate, house, party, votes_possible) VALUES (?, ?, ?, ?, 'representatives', 'Labor', 1)");
  const stmt = db.prepare("INSERT INTO interest_statements (aph_id, person_id, chamber, display_name, method, unverified) VALUES (?, ?, 'house', ?, 'pdf-text', 0)");
  const item = db.prepare("INSERT INTO interests (aph_id, category, holder, summary, fields) VALUES (?, ?, 'self', ?, '{}')");
  const change = db.prepare("INSERT INTO interest_alterations (aph_id, kind, category, holder, details, date) VALUES (?, 'addition', 'gifts', 'self', ?, '2026-01-01')");
  ["Aly", "Bell", "Cook"].forEach((surname, n) => {
    person.run(n + 1, "Test", surname, `Seat ${n}`);
    stmt.run(`A${n}`, n + 1, surname);
  });
  for (let i = 0; i < 130; i++) item.run(`A${i % 3}`, i % 2 ? "shareholdings" : "gifts", i < 5 ? `Qantas lounge ${i}` : `Item ${i}`);
  for (let i = 0; i < 20; i++) change.run(`A${i % 3}`, i < 2 ? `Qantas gift ${i}` : `Change ${i}`);
  return db;
}

test("total counts every match, not just the loaded page", () => {
  const r = searchInterestsPage(fixture(), { pageSize: 50 });
  assert.equal(r.total, 150);
  assert.equal(r.rows.length, 50);
  assert.equal(r.pages, 3);
  assert.deepEqual([r.from, r.to], [1, 50]);
});

test("the last page holds the remainder, and out-of-range pages are clamped", () => {
  const db = fixture();
  const last = searchInterestsPage(db, { pageSize: 50, page: 3 });
  assert.deepEqual([last.from, last.to, last.rows.length], [101, 150, 50]);
  assert.equal(searchInterestsPage(db, { pageSize: 50, page: 99 }).page, 3);
});

test("search filters the whole dataset, including rows beyond the first page", () => {
  const r = searchInterestsPage(fixture(), { q: "qantas", pageSize: 2 });
  assert.equal(r.total, 7); // 5 statement items + 2 changes, spread across all three members
  assert.equal(r.pages, 4);
});

test("statement items and later changes can be separated", () => {
  const db = fixture();
  assert.equal(searchInterestsPage(db, { kind: "statement" }).total, 130);
  assert.equal(searchInterestsPage(db, { kind: "changes" }).total, 20);
  assert.equal(searchInterestsPage(db, { kind: "changes", q: "qantas" }).total, 2);
});

test("category filter and empty results", () => {
  const db = fixture();
  assert.equal(searchInterestsPage(db, { category: "shareholdings" }).total, 65);
  const none = searchInterestsPage(db, { q: "no such thing" });
  assert.deepEqual([none.total, none.rows.length, none.from, none.pages], [0, 0, 0, 1]);
});

test("paging never repeats or skips rows, even when two members share a name", () => {
  const db = fixture();
  // Two different people both called "Test Bell".
  db.prepare("INSERT INTO people (id, first_name, last_name, electorate, house, party, votes_possible) VALUES (9, 'Test', 'Bell', 'Other seat', 'representatives', 'Liberal', 1)").run();
  db.prepare("INSERT INTO interest_statements (aph_id, person_id, chamber, display_name, method, unverified) VALUES ('B9', 9, 'house', 'Bell', 'pdf-text', 0)").run();
  for (let i = 0; i < 37; i++) db.prepare("INSERT INTO interests (aph_id, category, holder, summary, fields) VALUES ('B9', 'gifts', 'spouse', ?, '{}')").run(`Twin ${i}`);
  const all = searchInterestsPage(db, { pageSize: 1000 });
  const seen: string[] = [];
  for (let page = 1; page <= Math.ceil(all.total / 7); page++) {
    for (const r of searchInterestsPage(db, { pageSize: 7, page }).rows) seen.push(`${r.kind}:${r.id}`);
  }
  assert.equal(seen.length, all.total);
  assert.equal(new Set(seen).size, all.total);
  assert.deepEqual(seen, all.rows.map((r) => `${r.kind}:${r.id}`));
});

test("holders stay distinct and removals aren't subtracted from statement items", () => {
  const db = fixture();
  db.prepare("INSERT INTO interest_alterations (aph_id, kind, category, holder, details, date) VALUES ('A0', 'deletion', 'shareholdings', 'spouse', 'Sold Item 1', '2026-02-01')").run();
  const r = searchInterestsPage(db, { q: "Item 1" });
  const kinds = r.rows.map((x) => x.kind);
  assert.ok(kinds.includes("statement") && kinds.includes("deletion"), "both the original item and the removal are kept");
  assert.equal(r.rows.find((x) => x.kind === "deletion")!.holder, "spouse");
});
