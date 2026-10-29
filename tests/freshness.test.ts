import { test } from "node:test";
import assert from "node:assert/strict";
import { freshness } from "../src/lib/freshness";

test("a failed refresh after a good one is reported as failed, keeping the last good time", () => {
  assert.deepEqual(freshness("2026-10-29T10:00:00Z", "2026-10-28T09:00:00Z"), {
    status: "failed",
    succeeded: "2026-10-28T09:00:00Z",
    attempted: "2026-10-29T10:00:00Z",
  });
});

test("success at or after the last attempt is ok", () => {
  assert.equal(freshness("2026-10-29T10:00:00Z", "2026-10-29T10:05:00Z").status, "ok");
  assert.equal(freshness(undefined, "2026-10-29T10:05:00Z").status, "ok"); // imported before attempts were tracked
});

test("never imported, and first import failed", () => {
  assert.deepEqual(freshness(undefined, undefined), { status: "never" });
  assert.equal(freshness("2026-10-29T10:00:00Z", undefined).status, "failed");
});
