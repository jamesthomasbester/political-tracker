import { test } from "node:test";
import assert from "node:assert/strict";
import { federalCandidacy, incumbentStatus, latestByDistrict } from "../src/lib/candidacy";

test("incomplete candidate list: an absent incumbent is 'not announced', never 'retiring'", () => {
  assert.deepEqual(incumbentStatus("Pat Example", [{ name: "Sam Other", status: "announced" }]), { status: "not-announced" });
});

test("official list published without the incumbent is reported as such", () => {
  assert.deepEqual(incumbentStatus("Pat Example", [{ name: "Sam Other", status: "nominated" }]), { status: "not-nominated" });
});

test("incumbent on the list, vacant seat, and no list yet", () => {
  assert.equal(incumbentStatus("Pat Example", [{ name: "Pat Example", status: "announced" }]).status, "listed");
  assert.equal(incumbentStatus(null, [{ name: "Sam Other", status: "announced" }]).status, "vacant");
  assert.equal(incumbentStatus("Pat Example", []).status, "no-list");
});

test("a later by-election replaces the general election result for that district only", () => {
  const latest = latestByDistrict([
    { district: "Alpha", date: "2022-11-26", contest: "general" },
    { district: "Alpha", date: "2025-02-08", contest: "by-election" },
    { district: "Beta", date: "2022-11-26", contest: "general" },
  ]);
  assert.equal(latest.get("Alpha")!.contest, "by-election");
  assert.equal(latest.get("Beta")!.contest, "general");
});

test("before the official list, a sitting member only counts as a candidate once a source says so", () => {
  // Nobody announced: the Kooyong case.
  assert.deepEqual(federalCandidacy(1, []), { count: 0, sittingUnconfirmed: true });
  // Only other people announced.
  assert.deepEqual(federalCandidacy(1, [{ person_id: null }]), { count: 1, sittingUnconfirmed: true });
  // The sitting member has a sourced announcement, so counts once.
  assert.deepEqual(federalCandidacy(1, [{ person_id: 1 }, { person_id: null }]), { count: 2, sittingUnconfirmed: false });
  // Someone withdrew and was taken out of the list.
  assert.deepEqual(federalCandidacy(1, [{ person_id: null }].slice(1)), { count: 0, sittingUnconfirmed: true });
  // A vacant seat.
  assert.deepEqual(federalCandidacy(null, []), { count: 0, sittingUnconfirmed: false });
});
