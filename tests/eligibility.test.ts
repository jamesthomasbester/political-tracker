import { test } from "node:test";
import assert from "node:assert/strict";
import { chamberService, termSpans, withinService } from "../src/lib/eligibility";
import { applyCorrections, lookupName, nameIndex, parseOaDate, parseOffices, parseTerms } from "../src/lib/oa-terms";

// Synthetic fixtures only.
test("recorded terms are used when present, and a gap between terms isn't service", () => {
  const { spans, basis } = chamberService(
    [
      { from: "2016-07-02", to: "2022-05-21" },
      { from: "2025-05-03", to: null },
    ],
    [],
    ["2016-09-01"],
  );
  assert.equal(basis, "official");
  assert.equal(withinService("2023-06-01", spans), false, "between terms");
  assert.equal(withinService("2016-08-30", spans), true, "before their first recorded vote, but in office");
  assert.equal(withinService("2026-10-01", spans), true, "open-ended current term");
});

test("a long absence inside a recorded term still counts as service", () => {
  const { spans } = chamberService([{ from: "2019-07-01", to: null }], [], ["2019-08-01", "2021-03-01"]);
  assert.equal(withinService("2020-06-01", spans), true);
});

test("time as Speaker is cut out of a term, including both end days", () => {
  const spans = termSpans([{ from: "2016-07-02", to: null }], [{ from: "2022-07-26", to: null }]);
  assert.deepEqual(spans, [{ from: "2016-07-02", to: "2022-07-25" }]);
  const middle = termSpans([{ from: "2010-01-01", to: "2020-01-01" }], [{ from: "2015-01-01", to: "2016-01-01" }]);
  assert.deepEqual(middle, [
    { from: "2010-01-01", to: "2014-12-31" },
    { from: "2016-01-02", to: "2020-01-01" },
  ]);
});

test("with no recorded terms, service falls back to inference from votes", () => {
  const { spans, basis } = chamberService([], [], ["2020-01-01", "2020-03-01", "2021-06-01"]);
  assert.equal(basis, "inferred");
  assert.equal(spans.length, 2);
});

test("OpenAustralia dates parse with or without leading zeros and stray spaces", () => {
  assert.equal(parseOaDate("1.12.1984"), "1984-12-01");
  assert.equal(parseOaDate("01.02.1994 "), "1994-02-01");
  assert.equal(parseOaDate(""), null);
});

test("terms match people by their own id, exact name, or unambiguous first and last name", () => {
  const people = [
    ["1", "X1", "Mr Alex Quentin Sample", "", "the Hon. Alex Sample"],
    ["2", "X2", "Robin Jay Example"],
    ["3", "X3", "Robin Jay Example"],
    ["# a comment"],
  ];
  const names = nameIndex(people);
  assert.equal(lookupName(names, "Alex Sample"), 1);
  assert.equal(lookupName(names, "Alex Benedict Sample"), 1, "middle names differ");
  assert.equal(lookupName(names, "Robin Jay Example"), null, "shared by two people");
  const { terms, unmatched } = parseTerms(
    [
      ["member count", "person count", "name"],
      ["10", "", "Alex Sample", "Div", "NSW", "2.7.2016", "", "21.5.2022", "defeated", "LIB"],
      ["11", "3", "Robin Jay Example", "Div", "NSW", "3.5.2025", "", "", "still_in_office", "ALP"],
      ["12", "", "Robin Jay Example", "Div", "NSW", "3.5.2025", "", "", "still_in_office", "ALP"],
    ],
    "representatives",
    names,
  );
  assert.deepEqual(terms, [
    { personCount: 1, house: "representatives", from: "2016-07-02", to: "2022-05-21", reason: "defeated" },
    { personCount: 3, house: "representatives", from: "2025-05-03", to: null, reason: null },
  ]);
  assert.deepEqual(unmatched, ["Robin Jay Example"]);
});

test("ministerial roles parse from the ministers file, skipping header and blank rows", () => {
  const names = nameIndex([["1", "X1", "Alex Quentin Sample"]]);
  const { offices, unmatched } = parseOffices(
    [
      ["Name", "From", "To", "Ministers"],
      ["", "", "", ""],
      ["The Hon Dr Alex Sample MP", "01/06/2022", "", "Treasurer"],
      ["Senator the Hon Nobody Known", "01/06/2022", "13/05/2025", "Minister for Things"],
    ],
    "minister",
    names,
  );
  assert.deepEqual(offices, [{ personCount: 1, kind: "minister", role: "Treasurer", from: "2022-06-01", to: null }]);
  assert.deepEqual(unmatched, ["Senator the Hon Nobody Known"]);
});

test("a correction moves one role's start date and is marked; an unmatched correction is reported", () => {
  const rows = [
    { role: "Treasurer", from: "2022-06-01", to: null },
    { role: "Minister for Things", from: "2022-06-01", to: null },
  ];
  const { offices, unused } = applyCorrections(
    rows,
    [
      { role: "Treasurer", from: "2022-05-23", replaces_from: "2022-06-01" },
      { role: "Attorney-General", from: "2022-05-23", to: "2022-06-01" },
      { role: "Prime Minister", from: "2022-05-23", replaces_from: "2022-06-01" },
    ],
    (c) => ({ role: c.role, from: c.from, to: c.to ?? null }),
  );
  assert.deepEqual(offices, [
    { role: "Treasurer", from: "2022-05-23", to: null, corrected: true },
    { role: "Minister for Things", from: "2022-06-01", to: null },
    { role: "Attorney-General", from: "2022-05-23", to: "2022-06-01", corrected: true },
  ]);
  assert.equal(unused.length, 1);
  assert.equal(rows[0].from, "2022-06-01", "input rows aren't changed");
});

test("a shortened first name matches only when one person fits", () => {
  const names = nameIndex([
    ["1", "X1", "Matthew Sample"],
    ["2", "X2", "Pat Example"],
    ["3", "X3", "Patricia Example"],
  ]);
  assert.equal(lookupName(names, "Senator the Hon Matt Sample"), 1);
  assert.equal(lookupName(names, "Patr Example"), 3);
  assert.equal(lookupName(names, "Pa Example"), null, "too short to guess");
});
