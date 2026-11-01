import { test } from "node:test";
import assert from "node:assert/strict";
import { formatTelemetry, parseTelemetry } from "../src/lib/telemetry";

test("page views keep the path and referring site, never the query string", () => {
  const event = parseTelemetry({ kind: "view", path: "/donations?q=3040#top", ref: "Google.com" });
  assert.deepEqual(event, { kind: "view", path: "/donations", ref: "google.com" });
  assert.equal(formatTelemetry(event!, "AU"), "TELEMETRY kind=view path=/donations ref=google.com country=AU");
});

test("a referrer that isn't a bare host name is dropped, not logged", () => {
  assert.deepEqual(parseTelemetry({ kind: "view", path: "/", ref: "https://x.com/some page" }), { kind: "view", path: "/" });
});

test("anything unexpected is refused", () => {
  for (const bad of [
    null,
    "view",
    { kind: "view" },
    { kind: "view", path: "https://evil.example/" },
    { kind: "view", path: "/a b" },
    { kind: "view", path: "/a\nTELEMETRY kind=view path=/forged" },
    { kind: "view", path: `/${"a".repeat(200)}` },
    { kind: "other", path: "/" },
    { kind: "vital", path: "/", name: "Made-up", value: 1, rating: "good" },
    { kind: "vital", path: "/", name: "LCP", value: Number.NaN, rating: "good" },
    { kind: "vital", path: "/", name: "LCP", value: -1, rating: "good" },
    { kind: "vital", path: "/", name: "LCP", value: 1, rating: "great" },
    { kind: "error", path: "/", message: "" },
  ]) {
    assert.equal(parseTelemetry(bad), null, JSON.stringify(bad));
  }
});

test("vitals are rounded and logged on one line", () => {
  const event = parseTelemetry({ kind: "vital", path: "/statistics", name: "LCP", value: 1234.56789, rating: "poor" });
  assert.equal(formatTelemetry(event!), "TELEMETRY kind=vital path=/statistics name=LCP value=1234.568 rating=poor");
});

test("an error message can't forge a second log line or a field", () => {
  const event = parseTelemetry({ kind: "error", path: "/", message: "boom\nTELEMETRY kind=view path=/forged" });
  const line = formatTelemetry(event!);
  assert.equal(line.split("\n").length, 1);
  assert.equal(line.split(" ").length, 4);
  assert.equal((line.match(/kind=/g) ?? []).length, 1);
});

test("long error messages are cut short", () => {
  const event = parseTelemetry({ kind: "error", path: "/", message: "x".repeat(1000) });
  assert.equal(event?.kind === "error" && event.message.length, 300);
});

test("a country that isn't a two-letter code is left out", () => {
  const event = parseTelemetry({ kind: "view", path: "/" })!;
  assert.equal(formatTelemetry(event, "AU x=1"), "TELEMETRY kind=view path=/");
  assert.equal(formatTelemetry(event, null), "TELEMETRY kind=view path=/");
});
