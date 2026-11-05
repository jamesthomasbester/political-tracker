import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { finalTwo, firstPreferenceSwing, parseVecDistrict, seatTally, twoCandidateSwing } from "../src/lib/vec-results";

const final = fs.readFileSync("tests/fixtures/vec-district-final.html", "utf8");
const counting = fs.readFileSync("tests/fixtures/vec-district-counting.html", "utf8");

test("a finished VEC district page: elected member, counts, first preferences and the distribution", () => {
  const r = parseVecDistrict(final);
  assert.equal(r.district, "Albert Park");
  assert.deepEqual(r.elected, { name: "TAYLOR, Nina", party: "Australian Labor Party - Victorian Branch" });
  assert.deepEqual(r.counted, { enrolment: 48788, formal: 39110, informal: 1396, total: 40506, turnout_pct: 83.02 });
  assert.equal(r.first_preferences.length, 8);
  assert.deepEqual(r.first_preferences[0], { name: "TAYLOR, Nina", party: "Australian Labor Party - Victorian Branch", votes: 14254, pct: 36.45 });
  // A blank party is an independent.
  assert.equal(r.first_preferences.find((x) => x.name === "DRAGWIDGE, Georgie")?.party, "Independent");
  // The distribution table lists each candidate once, even where the page repeats rows.
  assert.deepEqual(r.after_preferences.map((x) => [x.name, x.pct]), [["TAYLOR, Nina", 61.15], ["SHERSON, Lauren", 38.85]]);
  assert.deepEqual(finalTwo(r).map((x) => x.name), ["TAYLOR, Nina", "SHERSON, Lauren"]);
});

test("a page during the count: nobody elected yet, and the final two come from the indicative count", () => {
  const r = parseVecDistrict(counting);
  assert.equal(r.elected, null);
  assert.equal(r.after_preferences.length, 0);
  assert.deepEqual(finalTwo(r).map((x) => [x.name, x.pct]), [["TAYLOR, Nina", 58.2], ["SHERSON, Lauren", 41.8]]);
});

test("a page without results is refused, not read as empty", () => {
  assert.throws(() => parseVecDistrict("<html><h1>Page not found</h1></html>"), /not a VEC district results page/);
  assert.throws(() => parseVecDistrict("<h1>Albert Park District results</h1><p>Results will appear after 6pm.</p>"), /no first-preference table/);
});

test("first-preference swing follows the party; independents are matched by name", () => {
  const prev = [
    { name: "TAYLOR, Nina", party: "Australian Labor Party - Victorian Branch", pct: 36.45 },
    { name: "SHERSON, Lauren", party: "Liberal", pct: 29.81 },
    { name: "DRAGWIDGE, Georgie", party: "Independent", pct: 5.87 },
  ];
  const now = [
    { name: "TAYLOR, Nina", party: "Australian Labor Party", pct: 33.0 },
    { name: "COOK, Andrew", party: "Liberal", pct: 32.5 },
    { name: "DRAGWIDGE, Georgie", party: "Independent", pct: 7.0 },
    { name: "KING, Adrian", party: "Independent", pct: 2.0 },
    { name: "LINDRUM, Tammy", party: "Pauline Hanson's One Nation", pct: 6.0 },
  ];
  assert.deepEqual(firstPreferenceSwing(now, prev), [-3.45, 2.69, 1.13, null, null]);
});

test("two-candidate swing only when the same two sides finished first and second", () => {
  const prev = [{ name: "A", party: "Labor", pct: 61.15 }, { name: "B", party: "Liberal", pct: 38.85 }];
  assert.equal(twoCandidateSwing([{ name: "C", party: "Liberal", pct: 52 }, { name: "A", party: "Labor", pct: 48 }], prev), 13.15);
  assert.equal(twoCandidateSwing([{ name: "A", party: "Labor", pct: 55 }, { name: "D", party: "Greens", pct: 45 }], prev), null);
});

test("seat tally separates seats won from seats where a party is ahead", () => {
  const tally = seatTally([
    { elected: { party: "Australian Labor Party" }, leader: null },
    { elected: null, leader: { party: "Australian Labor Party" } },
    { elected: null, leader: { party: "Liberal" } },
    { elected: null, leader: null },
  ]);
  assert.deepEqual(tally, [
    { party: "Labor", won: 1, leading: 1, total: 2 },
    { party: "Liberal", won: 0, leading: 1, total: 1 },
  ]);
});
