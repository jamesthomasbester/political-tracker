import { test } from "node:test";
import assert from "node:assert/strict";
import { PARLIAMENTS, inPeriod } from "../src/lib/parliaments";

test("every date falls in exactly one parliamentary period", () => {
  for (const date of ["2010-05-01", "2016-08-29", "2016-08-30", "2019-07-01", "2019-07-02", "2022-07-25", "2022-07-26", "2025-07-21", "2025-07-22", "2026-10-28"]) {
    const hits = PARLIAMENTS.filter((p) => inPeriod(date, p.key));
    assert.equal(hits.length, 1, `${date} matched ${hits.map((h) => h.key)}`);
  }
});

test("'all' includes everything", () => {
  assert.ok(inPeriod("1999-01-01", "all"));
});
