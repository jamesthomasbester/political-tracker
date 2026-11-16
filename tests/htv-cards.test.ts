import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { matchCards, parseHtvIndex, parseHtvTable, partyKey, type HtvCard } from "../src/lib/htv-cards";

const fixture = (f: string) => fs.readFileSync(`tests/fixtures/${f}`, "utf8");

test("the index page lists each district once, with the id its tables are requested by", () => {
  const areas = parseHtvIndex(fixture("vec-htv-index.html"));
  assert.deepEqual(areas.map((a) => a.district), ["Albert Park", "Ashwood"]);
  assert.equal(areas[0].areaId, "{0C138C8B-741B-4FFA-B1EB-076EB8D7B4A2}");
  assert.throws(() => parseHtvIndex("<html></html>"), /No districts/);
});

test("a party table: registrant, ISO date, number, type and an absolute link to the VEC's copy", () => {
  const cards = parseHtvTable(fixture("vec-htv-party.html"), "Albert Park", "party");
  assert.equal(cards.length, 30);
  assert.deepEqual(cards[0], {
    district: "Albert Park",
    category: "party",
    registered_by: "Australian Labor Party",
    registered: "2026-11-10",
    number: 74,
    type: "Combined",
    url: "https://www.vec.vic.gov.au/api/sitecore/HtvcResults/ViewCard?blobPath=0f255ccf-f8d7-43f6-8272-fcea03bad813%2Falp_combined_sm%20albert%20park_1.pdf&settingsItemId=%7B001D8F7A-28BA-45B7-897A-F0A24F37AEC3%7D",
  });
  // The VEC's "MEHTVC" is a multiple card.
  assert.equal(cards.find((c) => c.number === 893)?.type, "Multiple");
});

test("the independents' table has no type column, and the non-candidate table names its first column differently", () => {
  const ind = parseHtvTable(fixture("vec-htv-independent.html"), "Albert Park", "independent");
  assert.deepEqual(ind.map((c) => [c.registered_by, c.number, c.type]), [["DRAGWIDGE, Georgie", 1220, "Single"]]);
  const other = parseHtvTable(fixture("vec-htv-noncandidate.html"), "Ashwood", "non-candidate");
  assert.ok(other.length >= 1);
  assert.ok(other.every((c) => c.registered_by && c.url.startsWith("https://www.vec.vic.gov.au/")));
});

test("an empty or changed table: no rows is no cards, unknown columns stop the fetch", () => {
  assert.deepEqual(parseHtvTable("<p>No registered how-to-vote cards are available</p>", "Bass", "party"), []);
  assert.throws(() => parseHtvTable("<table><thead><tr><th>Who</th></tr></thead><tbody></tbody></table>", "Bass", "party"), /unexpected card table columns/);
});

test("party names compare across the candidate list's registered names and the card tables' short ones", () => {
  const same = [
    ["Australian Labor Party - Victorian Branch", "Australian Labor Party"],
    ["Liberal Party of Australia - Victorian Division", "Liberal"],
    ["Australian Greens Victoria", "The Greens"],
    ["National Party of Australia - Victoria", "The Nationals"],
    ["Family First Victoria", "Family First"],
    ["Libertarian Party (formerly Liberal Democrats)", "Libertarian Party"],
    ["Shooters, Fishers and Farmers Party Victoria", "Shooters, Fishers and Farmers Party"],
  ];
  for (const [a, b] of same) assert.equal(partyKey(a), partyKey(b), `${a} / ${b}`);
  assert.notEqual(partyKey("Libertarian Party (formerly Liberal Democrats)"), partyKey("Liberal"));
  assert.notEqual(partyKey("Democratic Labour Party (DLP)"), partyKey("Australian Labor Party"));
});

const card = (over: Partial<HtvCard>): HtvCard => ({
  district: "Albert Park", category: "party", registered_by: "", registered: "2026-11-12", number: 1, type: "Single", url: "https://x/", ...over,
});

test("cards go to the matching candidate; anything that can't be placed is kept apart, never guessed", () => {
  const candidates = [
    { name: "Nina Taylor", party: "Australian Labor Party - Victorian Branch" },
    { name: "Georgie Dragwidge", party: "Independent" },
    { name: "Caroline White", party: "Independent" },
    { name: "Adrian William King", party: "Independent" },
  ];
  const { byCandidate, others } = matchCards(candidates, [
    card({ registered_by: "Australian Labor Party", number: 74, registered: "2026-11-11" }),
    card({ registered_by: "Australian Labor Party", number: 12, registered: "2026-11-10" }),
    card({ category: "independent", registered_by: "DRAGWIDGE, Georgie", number: 1220 }),
    // A candidate who registered as a non-candidate, under their own name.
    card({ category: "non-candidate", registered_by: "Caroline White", number: 697 }),
    card({ category: "non-candidate", registered_by: "Victorian Trades Hall Council", number: 700 }),
    // A party with no candidate here.
    card({ registered_by: "The Greens", number: 952 }),
  ]);
  assert.deepEqual(byCandidate.map((b) => [b.candidate.name, b.cards.map((c) => c.number)]), [
    ["Nina Taylor", [12, 74]], // oldest registration first
    ["Georgie Dragwidge", [1220]],
    ["Caroline White", [697]],
    ["Adrian William King", []],
  ]);
  assert.deepEqual(others.map((c) => c.number), [700, 952]);
});
