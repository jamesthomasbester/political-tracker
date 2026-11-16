import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { csvRecords } from "../src/lib/csv";
import { aggregate, byCategory, byQuarter, financialYear, matchClaimant, median, periodLabel, periodOptions, spanLabel, type Claimant, type MatchPerson } from "../src/lib/expenses";
import { quarterFromTitle } from "../scripts/ingest-expenses";

test("an extract is summed by office, quarter, category and subcategory", () => {
  const { claimants, totals } = aggregate(csvRecords(fs.readFileSync("tests/fixtures/ipea-expenses.csv", "utf8")));
  assert.deepEqual([...claimants.keys()].sort(), ["CASU|||Special Unit", "KHAP|KHALIL|Peter|Parliamentarian", "POCD|POCOCK|David|Parliamentarian"]);
  // A unit with no surname keeps its key fields (an early bug dropped blank fields).
  assert.equal(claimants.get("CASU|||Special Unit")?.full_name, "Caucus Support Unit");
  assert.equal(claimants.get("POCD|POCOCK|David|Parliamentarian")?.state, "ACT");
  const khalil = totals.filter((t) => t.claimant.startsWith("KHAP"));
  assert.deepEqual(khalil, [
    { claimant: "KHAP|KHALIL|Peter|Parliamentarian", period: "2026Q03", category: "Office Administration", subcategory: "Printing and Communications", amount: 1168.85, items: 4 },
  ]);
});

test("a changed layout or a bad amount stops the import", () => {
  assert.throws(() => aggregate([{ Surname: "X", Amount: "1" }]), /unexpected columns/);
  const [row] = csvRecords(fs.readFileSync("tests/fixtures/ipea-expenses.csv", "utf8"));
  assert.throws(() => aggregate([{ ...row, Amount: "n/a" }]), /not a number/);
});

const people: MatchPerson[] = [
  { id: 1, first_name: "Peter", last_name: "Khalil", electorate: "Wills", house: "representatives" },
  { id: 2, first_name: "Sam", last_name: "McMahon", electorate: "NT", house: "senate" },
  { id: 3, first_name: "Jacinta", last_name: "Collins", electorate: "Victoria", house: "senate" },
  { id: 4, first_name: "Julie", last_name: "Collins", electorate: "Franklin", house: "representatives" },
  { id: 5, first_name: "Jessica", last_name: "Collins", electorate: "NSW", house: "senate" },
  { id: 6, first_name: "Kevin", last_name: "Andrews", electorate: "Menzies", house: "representatives" },
  { id: 7, first_name: "Karen", last_name: "Andrews", electorate: "McPherson", house: "representatives" },
  { id: 8, first_name: "Damian", last_name: "Drum", electorate: "Murray", house: "representatives" },
  { id: 9, first_name: "Brendan", last_name: "O'Connor", electorate: "Gorton", house: "representatives" },
  { id: 10, first_name: "John", last_name: "Smith", electorate: "Queensland", house: "senate" },
  { id: 11, first_name: "John", last_name: "Smith", electorate: "Tasmania", house: "senate" },
];
const office = (over: Partial<Claimant>): Claimant => ({
  office_code: "X", surname: "", first_name: "", role: "Parliamentarian", full_name: "", electorate: "", state: "", party: "", ...over,
});

test("offices are matched by name, narrowed by seat or state, and never guessed", () => {
  assert.equal(matchClaimant(office({ surname: "KHALIL", first_name: "Peter", electorate: "WILLS", state: "VIC" }), people), 1);
  // Formal and short first names; a state written as an abbreviation.
  assert.equal(matchClaimant(office({ surname: "MCMAHON", first_name: "Samantha", state: "NT" }), people), 2);
  assert.equal(matchClaimant(office({ surname: "COLLINS", first_name: "Jess", state: "NSW" }), people), 5);
  assert.equal(matchClaimant(office({ surname: "COLLINS", first_name: "Julie", electorate: "FRANKLIN", state: "TAS" }), people), 4);
  // A renamed seat: the name alone is unique.
  assert.equal(matchClaimant(office({ surname: "DRUM", first_name: "Damian", electorate: "NICHOLLS", state: "VIC" }), people), 8);
  // Punctuation in surnames; former roles with no seat.
  assert.equal(matchClaimant(office({ surname: "O'CONNOR", first_name: "Brendan", role: "Post Retirement Traveller" }), people), 9);
  // Two people with the same name and no seat or state to tell them apart.
  assert.equal(matchClaimant(office({ surname: "SMITH", first_name: "John" }), people), null);
  assert.equal(matchClaimant(office({ surname: "SMITH", first_name: "John", state: "TAS" }), people), 11);
  // A surname alone isn't enough without the seat.
  assert.equal(matchClaimant(office({ surname: "ANDREWS", first_name: "Kim" }), people), null);
  assert.equal(matchClaimant(office({ surname: "ANDREWS", first_name: "Kim", electorate: "MCPHERSON", state: "QLD" }), people), 7);
  assert.equal(matchClaimant(office({ surname: "", first_name: "", full_name: "Caucus Support Unit", role: "Special Unit" }), people), null);
});

test("quarters, financial years and the periods a page offers", () => {
  assert.equal(periodLabel("2026Q03"), "Jul–Sep 2026");
  assert.equal(financialYear("2026Q03"), "2026–27");
  assert.equal(financialYear("2026Q02"), "2025–26");
  assert.equal(spanLabel(["2026Q03", "2025Q04", "2026Q01", "2026Q02"]), "Oct 2025 – Sep 2026");
  assert.equal(spanLabel(["2026Q03"]), "Jul–Sep 2026");
  const opts = periodOptions(["2025Q02", "2025Q03", "2025Q04", "2026Q01", "2026Q02", "2026Q03"]);
  assert.deepEqual(
    opts.map((o) => [o.key, o.label, o.periods.length, o.partial]),
    [
      ["recent", "Latest 4 quarters", 4, false],
      ["2026–27", "2026–27 (Jul–Sep 2026)", 1, true],
      ["2025–26", "2025–26", 4, false],
      ["2024–25", "2024–25 (Apr–Jun 2025)", 1, true],
    ],
  );
  assert.deepEqual(periodOptions([]), []);
});

test("dataset titles give the quarter, its first day and last day", () => {
  assert.deepEqual(quarterFromTitle("Current and Former Parliamentarians’ Expenditure 1 July to 30 September 2026"), { period: "2026Q03", start: "2026-07-01", end: "2026-09-30" });
  assert.deepEqual(quarterFromTitle("Current and Former Parliamentarians' Expenditure 1 October to 31 December 2017"), { period: "2017Q04", start: "2017-10-01", end: "2017-12-31" });
  assert.equal(quarterFromTitle("Parliamentarians' expenditure guide"), null);
});

test("a member's claims by category, by quarter, and the median", () => {
  const rows = [
    { period: "2026Q02", category: "Office Facilities", subcategory: "", amount: 100, items: 1 },
    { period: "2026Q03", category: "Office Administration", subcategory: "Printing and Communications", amount: 50, items: 3 },
    { period: "2026Q03", category: "Office Administration", subcategory: "Publications", amount: 80, items: 2 },
  ];
  assert.deepEqual(byCategory(rows), [
    { category: "Office Administration", amount: 130, items: 5, subcategories: [{ subcategory: "Publications", amount: 80, items: 2 }, { subcategory: "Printing and Communications", amount: 50, items: 3 }] },
    // A category with no subcategory lists itself.
    { category: "Office Facilities", amount: 100, items: 1, subcategories: [{ subcategory: "Office Facilities", amount: 100, items: 1 }] },
  ]);
  // A quarter with nothing claimed shows as 0 rather than disappearing.
  assert.deepEqual(byQuarter(rows, ["2026Q03", "2026Q01", "2026Q02"]), [
    { period: "2026Q01", amount: 0 },
    { period: "2026Q02", amount: 100 },
    { period: "2026Q03", amount: 130 },
  ]);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});
