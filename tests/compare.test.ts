import { test } from "node:test";
import assert from "node:assert/strict";
import { comparePolicyVotes } from "../src/lib/compare";

const v = (division_id: number, vote: string | null, policy_vote = "aye", date = "2024-01-01", policy_id = 1) => ({ policy_id, division_id, date, policy_vote, vote });

test("only divisions both members voted in are compared", () => {
  // A voted in 1,2,3; B only in 3 and 4 (joined later).
  const r = comparePolicyVotes([v(1, "aye"), v(2, "aye"), v(3, "no")], [v(3, "aye"), v(4, "aye")]).get(1)!;
  assert.equal(r.shared, 1);
  assert.equal(r.aInLine, 0); // A voted no on the shared division
  assert.equal(r.bInLine, 1);
});

test("no comparable votes yields no comparison at all, not 0%", () => {
  const r = comparePolicyVotes([v(1, "aye", "aye", "2010-01-01")], [v(2, "aye", "aye", "2025-01-01")]);
  assert.equal(r.size, 0);
});

test("non-votes on either side don't count as shared", () => {
  const r = comparePolicyVotes([v(1, null), v(2, "aye")], [v(1, "no"), v(2, null)]);
  assert.equal(r.size, 0);
});

test("negatively worded policy positions: in line means matching the policy's vote, not voting Aye", () => {
  const r = comparePolicyVotes([v(1, "no", "no3")], [v(1, "aye", "no3")]).get(1)!;
  assert.deepEqual([r.aInLine, r.bInLine], [1, 0]);
});

test("the shared period is reported", () => {
  const r = comparePolicyVotes([v(1, "aye", "aye", "2023-05-01"), v(2, "aye", "aye", "2025-02-01")], [v(1, "aye", "aye", "2023-05-01"), v(2, "no", "aye", "2025-02-01")]).get(1)!;
  assert.deepEqual([r.from, r.to, r.shared], ["2023-05-01", "2025-02-01", 2]);
});
