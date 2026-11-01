import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { applySchema } from "../src/lib/db";
import { searchDivisions } from "../src/lib/division-search";

function setup() {
  const db = new Database(":memory:");
  applySchema(db);
  db.prepare("INSERT INTO people (id, first_name, last_name, electorate, house, party) VALUES (1, 'A', 'B', 'C', 'representatives', 'Labor')").run();
  const add = db.prepare("INSERT INTO divisions (id, house, name, date, number, summary, edited) VALUES (?, ?, ?, ?, 1, ?, ?)");
  const vote = db.prepare("INSERT INTO votes (division_id, person_id, vote) VALUES (?, 1, 'aye')");
  const rows: [number, string, string, string, string, number][] = [
    [1, "representatives", "Online Safety Amendment Bill 2024", "2024-01-01", "", 1],
    [2, "representatives", "Online Safety Amendment Bill 2026", "2026-01-01", "", 1],
    [3, "senate", "Online Safety Amendment Bill 2026", "2026-02-01", "", 1],
    [4, "representatives", "Family Assistance Bill", "2026-03-01", "This would change online safety rules.", 1],
    [5, "representatives", "Treasury Laws Bill", "2026-04-01", "Colin Boyce said housing", 0],
    [6, "representatives", "Discount of 100% Bill", "2026-05-01", "", 1],
  ];
  for (const r of rows) {
    add.run(...r);
    vote.run(r[0]);
  }
  add.run(7, "representatives", "Online Safety Bill with no votes loaded", "2026-06-01", "", 1);
  return db;
}
const ids = (r: { rows: { id: number }[] }) => r.rows.map((d) => d.id);

test("every word has to match, in any order and any case", () => {
  assert.deepEqual(ids(searchDivisions(setup(), "representatives", "SAFETY online 2026", 10)), [2]);
  assert.deepEqual(ids(searchDivisions(setup(), "representatives", "online nonsense", 10)), []);
});

test("matches in the name come first, then the newest", () => {
  assert.deepEqual(ids(searchDivisions(setup(), "representatives", "online safety", 10)), [2, 1, 4]);
});

test("only the chosen chamber is searched", () => {
  assert.deepEqual(ids(searchDivisions(setup(), "senate", "online", 10)), [3]);
});

test("raw Hansard text in unedited summaries isn't searched", () => {
  assert.deepEqual(ids(searchDivisions(setup(), "representatives", "Boyce", 10)), []);
});

test("% and _ are ordinary characters", () => {
  assert.deepEqual(ids(searchDivisions(setup(), "representatives", "%", 10)), [6]);
  assert.deepEqual(ids(searchDivisions(setup(), "representatives", "_", 10)), []);
});

test("the total counts past the limit, and a limit of 0 only counts", () => {
  const limited = searchDivisions(setup(), "representatives", "bill", 2);
  assert.equal(limited.rows.length, 2);
  assert.equal(limited.total, 5);
  const counted = searchDivisions(setup(), "representatives", "bill", 0);
  assert.deepEqual(counted, { rows: [], total: 5 });
});

test("a blank search matches nothing", () => {
  assert.deepEqual(searchDivisions(setup(), "representatives", "   ", 10), { rows: [], total: 0 });
});
