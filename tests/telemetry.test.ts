import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSearchTerm, formatTelemetry, parseTelemetry, shouldRecord } from "../src/lib/telemetry";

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

test("opened pages are counted under a readable name that stays one field", () => {
  const event = parseTelemetry({ kind: "open", type: "member", label: "Anika  Wells", path: "/members/1", sid: "abcdef1234567890" });
  assert.equal(formatTelemetry(event!, "AU"), "TELEMETRY kind=open type=member label=Anika_Wells path=/members/1 sid=abcdef1234567890 country=AU");
});

test("a label can't forge a field or a line", () => {
  const event = parseTelemetry({ kind: "click", type: "campaign-website", label: "Jo\nTELEMETRY kind=view path=/forged", path: "/" });
  const line = formatTelemetry(event!);
  assert.equal(line.split("\n").length, 1);
  assert.equal((line.match(/kind=/g) ?? []).length, 1);
  assert.equal((line.match(/path=/g) ?? []).length, 1);
});

test("only known types are counted", () => {
  assert.equal(parseTelemetry({ kind: "open", type: "made-up", label: "x", path: "/" }), null);
  assert.equal(parseTelemetry({ kind: "click", type: "made-up", label: "x", path: "/" }), null);
  assert.equal(parseTelemetry({ kind: "open", type: "member", label: "   ", path: "/" }), null);
});

test("a visit ID has to look like one, and is dropped otherwise", () => {
  assert.deepEqual(parseTelemetry({ kind: "view", path: "/", sid: "not a valid id!" }), { kind: "view", path: "/" });
});

test("a view can say which page came before it", () => {
  const event = parseTelemetry({ kind: "view", path: "/policies/1?x=1", from: "/policies?q=housing" });
  assert.equal(formatTelemetry(event!), "TELEMETRY kind=view path=/policies/1 from=/policies");
});

test("searches never carry a visit ID, page or country", () => {
  const event = parseTelemetry({ kind: "search", area: "votes", term: "Online Safety", results: 20, sid: "abcdef1234567890", path: "/divisions" });
  assert.deepEqual(event, { kind: "search", area: "votes", term: "online_safety", results: 20 });
  assert.equal(formatTelemetry(event!, "AU"), "TELEMETRY kind=search area=votes term=online_safety results=20");
});

test("search terms that could locate or identify someone aren't kept", () => {
  assert.equal(cleanSearchTerm("3040", "votes"), "postcode");
  assert.equal(cleanSearchTerm("812", "home"), "postcode");
  assert.equal(cleanSearchTerm("someone@example.com", "votes"), "redacted");
  assert.equal(cleanSearchTerm("0412345678", "donors"), "redacted");
  assert.equal(cleanSearchTerm("12 Smith St", "home"), "redacted");
  assert.equal(cleanSearchTerm("Bill 2026", "votes"), "bill_2026");
  assert.equal(cleanSearchTerm("   ", "votes"), null);
});

test("obvious bots and other sites' posts are dropped", () => {
  const chrome = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
  const h = (init: Record<string, string>) => new Headers(init);
  assert.equal(shouldRecord(h({ "user-agent": chrome, "sec-fetch-site": "same-origin" })), true);
  assert.equal(shouldRecord(h({ "user-agent": chrome, "sec-fetch-site": "cross-site" })), false);
  assert.equal(shouldRecord(h({ "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" })), false);
  assert.equal(shouldRecord(h({ "user-agent": "curl/8.0" })), false);
  assert.equal(shouldRecord(h({})), false);
});
