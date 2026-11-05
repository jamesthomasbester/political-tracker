import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMargin, residentShare, party, partyAbbr, displayName, parseSuburbQuery, localityRegion } from "../src/lib/format";

test("close margins never round to zero", () => {
  assert.equal(formatMargin(0.0384), "0.04 pts");
  assert.equal(formatMargin(0.004), "under 0.01 pts");
  assert.equal(formatMargin(12.46), "12.5 pts");
});

test("small postcode shares say 'under 1%' rather than 0%", () => {
  assert.equal(residentShare(0.004), "under 1%");
  assert.equal(residentShare(0.631), "about 63%");
});

test("party codes and electoral-commission names", () => {
  assert.equal(partyAbbr("Australian Labor Party - Victorian Branch"), "ALP");
  assert.equal(partyAbbr("Victorian Socialists"), "VS");
  assert.equal(displayName("McLELLAND-HOWE, Vyonne"), "Vyonne McLelland-Howe");
});

test("the Liberal Democrats and Libertarians are never labelled as Liberals", () => {
  assert.equal(partyAbbr("Liberal Democrats"), "LDP");
  assert.equal(partyAbbr("Liberal Democratic Party"), "LDP");
  assert.equal(partyAbbr("Libertarian Party"), "LBT");
  assert.equal(party("Liberal Democrats").color, "other");
  assert.equal(partyAbbr("Liberal"), "LIB");
  assert.equal(party("Liberal National Party of Queensland").short, "LNP");
});

test("Victorian Socialists have their own colour; Socialist Alliance doesn't borrow it", () => {
  assert.equal(party("Victorian Socialists").color, "socialists");
  assert.equal(party("Socialist Alliance").color, "other");
});

import { positionLabel, isNotEnough } from "../src/lib/format";

test("TVFY 'not_enough' is shown as such, never as a position, even with a 100% score", () => {
  assert.equal(positionLabel("not_enough", 100), "Not enough votes to say");
  assert.ok(isNotEnough("not_enough"));
});

test("TVFY's category wins over the score at band edges", () => {
  // TVFY placed a 95% score in for2; recomputing from the score would say for3.
  assert.equal(positionLabel("for2", 95), "Voted almost always for");
  assert.equal(positionLabel(null, 95), "Voted consistently for"); // fallback only when no category is stored
});

test("suburb searches accept a trailing state and postcode", () => {
  assert.deepEqual(parseSuburbQuery("Ascot Vale"), { name: "Ascot Vale" });
  assert.deepEqual(parseSuburbQuery("Ascot Vale VIC 3032"), { name: "Ascot Vale", state: "VIC" });
  assert.deepEqual(parseSuburbQuery("richmond, vic"), { name: "richmond", state: "VIC" });
  // A short last word that isn't a state stays part of the name.
  assert.deepEqual(parseSuburbQuery("Mount Isa"), { name: "Mount Isa" });
  assert.equal(localityRegion("Richmond (Mackay - Qld)"), "near Mackay");
  assert.equal(localityRegion("Richmond (Vic.)"), null);
});
