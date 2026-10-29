import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMargin, residentShare, partyAbbr, displayName } from "../src/lib/format";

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
