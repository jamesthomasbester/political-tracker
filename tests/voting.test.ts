import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { districtUrl, type VotingInfo } from "../src/lib/voting";

test("district links fill in the district's slug, and an unset link stays unset", () => {
  assert.equal(districtUrl("https://example.org/htv/{slug}-district", "South-West Coast"), "https://example.org/htv/south-west-coast-district");
  assert.equal(districtUrl("https://example.org/centres", "Albert Park"), "https://example.org/centres");
  assert.equal(districtUrl(null, "Albert Park"), null);
});

test("election.json's voting block is complete and links only to https pages", () => {
  const voting = JSON.parse(fs.readFileSync("data/vic/election.json", "utf8")).voting as VotingInfo;
  for (const key of ["checked", "ballot_guide_url", "assembly_instructions", "council_instructions", "voting_options_url", "voting_centres_url", "how_to_vote_cards_url", "notes"]) {
    assert.ok(key in voting, `voting.${key} is missing`);
  }
  const links = [voting.ballot_guide_url, voting.voting_options_url, voting.voting_centres_url, voting.how_to_vote_cards_url, ...voting.notes.map((n) => n.source.url)];
  for (const url of links.filter(Boolean)) assert.match(url!, /^https:\/\//);
  assert.ok(voting.checked === null || /^\d{4}-\d{2}-\d{2}$/.test(voting.checked));
  // Instructions are the VEC's words: none without a date someone checked them.
  if (voting.assembly_instructions || voting.council_instructions) assert.ok(voting.checked, "set voting.checked when adding instructions");
});
