import { test } from "node:test";
import assert from "node:assert/strict";
import { brandedTitle, clip, correctionHref, isOpenEndedSearch, pageMeta } from "../src/lib/seo";

test("the brand is added only where the title still fits in a search result", () => {
  assert.equal(brandedTitle("Anthony Albanese’s register of interests"), "Anthony Albanese’s register of interests | Political Tracker");
  assert.equal(brandedTitle("Melbourne district candidates | 2026 Victorian state election"), "Melbourne district candidates | 2026 Victorian state election");
});

test("descriptions are cut at a word boundary", () => {
  assert.equal(clip("short"), "short");
  const long = clip("word ".repeat(60));
  assert.ok(long.length <= 160);
  assert.ok(long.endsWith("word…"));
});

test("only a search with text in it counts as an open-ended search", () => {
  assert.equal(isOpenEndedSearch(undefined), false);
  assert.equal(isOpenEndedSearch("  "), false);
  assert.equal(isOpenEndedSearch("3000"), true);
  assert.equal(isOpenEndedSearch(["a", "b"]), true);
});

test("page metadata has one canonical, a share preview, and noindex only when asked", () => {
  const meta = pageMeta({ title: "T", description: "D", path: "/x" });
  assert.equal(meta.alternates?.canonical, "/x");
  assert.equal(meta.openGraph?.url, "/x");
  assert.equal(meta.robots, undefined);
  assert.deepEqual(pageMeta({ title: "T", description: "D", path: "/x", noindex: true }).robots, { index: false, follow: true });
});

test("the correction link names the record and its page", () => {
  const href = decodeURIComponent(correctionHref("Division 12", "/divisions/12"));
  assert.ok(href.startsWith("mailto:support@political-tracker.com?subject=Correction: Division 12"));
  assert.ok(href.includes("https://political-tracker.com/divisions/12"));
});
