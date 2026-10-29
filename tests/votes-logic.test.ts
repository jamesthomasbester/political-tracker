import { test } from "node:test";
import assert from "node:assert/strict";
import { serviceSpans, withinService } from "../src/lib/eligibility";
import { partyLine } from "../src/lib/party-line";

// Synthetic fixtures only.
test("different service periods: a gap between terms is not counted as absence", () => {
  // Served 2019–2022, lost the seat, returned in 2025 (like a member who regains a seat).
  const spans = serviceSpans(["2019-07-02", "2019-11-28", "2020-02-04", "2020-06-10", "2020-10-06", "2021-02-02", "2021-06-15", "2021-10-19", "2022-02-14", "2025-07-23", "2025-09-01"]);
  assert.deepEqual(spans, [
    { from: "2019-07-02", to: "2022-02-14" },
    { from: "2025-07-23", to: "2025-09-01" },
  ]);
  assert.equal(withinService("2023-06-01", spans), false, "between terms");
  assert.equal(withinService("2020-06-01", spans), true, "inside a term");
});

test("ordinary recesses don't split a period of service", () => {
  const spans = serviceSpans(["2024-03-28", "2024-05-14", "2024-08-12", "2024-11-28", "2025-02-04"]);
  assert.equal(spans.length, 1);
});

test("no votes at all means no period of service, so nothing counts as missed", () => {
  assert.deepEqual(serviceSpans([]), []);
  assert.equal(withinService("2024-01-01", []), false);
});

test("party line uses colleagues only, excluding the member", () => {
  // 2 colleagues voted no; the member voted aye.
  assert.deepEqual(partyLine("Liberal Party", "aye", { aye: 0, no: 2 }), { status: "against", colleagues: 2 });
  assert.deepEqual(partyLine("Liberal Party", "no", { aye: 0, no: 2 }), { status: "with", colleagues: 2 });
});

test("tied party votes are never flagged", () => {
  assert.deepEqual(partyLine("Australian Greens", "aye", { aye: 3, no: 3 }), { status: "tie", colleagues: 6 });
});

test("single-member parties have no colleagues to compare with", () => {
  assert.deepEqual(partyLine("Centre Alliance", "aye", { aye: 0, no: 0 }), { status: "no-colleagues" });
});

test("independents, presiding officers and unknown parties are not applicable", () => {
  assert.equal(partyLine("Independent", "aye", { aye: 0, no: 5 }).status, "not-applicable");
  assert.equal(partyLine("SPK", "aye", { aye: 0, no: 5 }).status, "not-applicable");
  assert.equal(partyLine(null, "aye", { aye: 0, no: 5 }).status, "not-applicable");
});

test("party changes: the flag follows the party at the time of each vote", () => {
  // Same member, two divisions: a National in 2023, One Nation in 2026.
  assert.equal(partyLine("National Party", "aye", { aye: 10, no: 0 }).status, "with");
  assert.equal(partyLine("Pauline Hanson's One Nation Party", "aye", { aye: 0, no: 1 }).status, "against");
});
