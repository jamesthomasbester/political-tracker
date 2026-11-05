import { test } from "node:test";
import assert from "node:assert/strict";
import { csvRecords } from "../src/lib/csv";
import { ballotName, mergeNominations, parseNominations, type CandidateRecord } from "../src/lib/nominations";

const DISTRICTS = ["Albert Park", "Bendigo East", "South-West Coast"];
const VEC = { label: "VEC official candidate list", url: "https://www.vec.vic.gov.au/example", accessed: "2026-11-09" };
const TALLY = { label: "Tally Room 2026 seat guide", url: "https://www.tallyroom.com.au/vic2026/x", accessed: "2026-10-29" };

const announced = (district: string, name: string, party: string, extra: Partial<CandidateRecord> = {}): CandidateRecord => ({
  district,
  name,
  party,
  status: "announced",
  website: null,
  bio: null,
  sources: [],
  reviewed: false,
  listed_by: TALLY,
  ...extra,
});

const LIST = `District,Ballot Position,Candidate Name,Party
Albert Park District,2,"TAYLOR, Nina",Australian Labor Party
Albert Park District,1,"SMITH, Robert",Liberal
Albert Park District,3,"NGUYEN, An",
Bendigo East District,1,"RICKWOOD, Timothy",Australian Labor Party
Bendigo East District,2,"WRIGHT, Liz",Independent
South-West Coast District,1,"O'BRIEN, MARY JANE",Australian Greens
`;

test("ballot names become given name then surname", () => {
  assert.equal(ballotName("TAYLOR, Nina"), "Nina Taylor");
  assert.equal(ballotName("O'BRIEN, MARY JANE"), "Mary Jane O'Brien");
  assert.equal(ballotName("Nina TAYLOR"), "Nina Taylor");
  assert.equal(ballotName("Nina Taylor"), "Nina Taylor");
  assert.equal(ballotName("McLELLAND-HOWE, Vyonne"), "Vyonne McLelland-Howe");
});

test("the official list is read in ballot order, with VEC district names and blank parties", () => {
  const n = parseNominations(csvRecords(LIST), DISTRICTS);
  assert.deepEqual(
    n.filter((x) => x.district === "Albert Park").map((x) => [x.position, x.name, x.party]),
    [
      [1, "Robert Smith", "Liberal"],
      [2, "Nina Taylor", "Australian Labor Party"],
      [3, "An Nguyen", "Independent"],
    ],
  );
  assert.equal(n.find((x) => x.district === "South-West Coast")?.name, "Mary Jane O'Brien");
});

test("separate surname and given-name columns work, and Legislative Council rows are skipped", () => {
  const csv = `Electorate,Position,Surname,Given Names,Political Party,House
Albert Park,1,TAYLOR,Nina,Labor,Legislative Assembly
Bendigo East,1,WRIGHT,Liz,,Legislative Assembly
South-West Coast,1,SMITH,Ann,Greens,Legislative Assembly
Western Victoria Region,1,JONES,Pat,Greens,Legislative Council`;
  const n = parseNominations(csvRecords(csv), DISTRICTS);
  assert.deepEqual(n.map((x) => x.name), ["Nina Taylor", "Liz Wright", "Ann Smith"]);
});

test("a malformed list is refused with every problem listed", () => {
  const csv = `District,Ballot Position,Candidate Name,Party
Albert Park,1,"TAYLOR, Nina",Labor
Albert Park,3,"SMITH, Robert",Liberal
Bendigo Eats,1,"WRIGHT, Liz",
South-West Coast,first,"O'BRIEN, Mary",Greens`;
  assert.throws(() => parseNominations(csvRecords(csv), DISTRICTS), (err: Error) => {
    assert.match(err.message, /unknown district "Bendigo Eats"/);
    assert.match(err.message, /ballot position "first"/);
    assert.match(err.message, /Albert Park: ballot positions should run 1 to 2, got 1, 3/);
    assert.match(err.message, /district\(s\) have no candidates: Bendigo East, South-West Coast/);
    return true;
  });
});

test("unrecognised columns are named so the header can be fixed", () => {
  assert.throws(() => parseNominations(csvRecords("Seat,Number,Who\nAlbert Park,1,X"), DISTRICTS), /Couldn't find a column for: district, ballot position, candidate name \(or surname\), party\. Columns in the file: "Seat", "Number", "Who"/);
});

test("a partial list is allowed only when asked for", () => {
  const csv = `District,Ballot Position,Candidate Name,Party\nAlbert Park,1,"TAYLOR, Nina",Labor`;
  assert.throws(() => parseNominations(csvRecords(csv), DISTRICTS), /--partial/);
  assert.equal(parseNominations(csvRecords(csv), DISTRICTS, { partial: true }).length, 1);
});

test("nominees keep their profiles; non-nominees are flagged, never deleted", () => {
  const existing = [
    announced("Albert Park", "Nina Taylor", "Labor", { bio: "Sitting member.", reviewed: true, website: "https://example.org/nina", sources: [TALLY] }),
    announced("Albert Park", "Rob Smith", "Liberal", { bio: "Lawyer." }), // "Robert" on the ballot
    announced("Albert Park", "Kim Lee", "Greens", { bio: "Withdrew before nominations." }),
    announced("Bendigo East", "Tim Rickwood", "Labor"),
    announced("Bendigo East", "Liz Wright", "Independent"),
    announced("South-West Coast", "Mary O'Brien", "Greens"),
  ];
  const { candidates, report } = mergeNominations(existing, parseNominations(csvRecords(LIST), DISTRICTS), VEC);
  const get = (name: string) => candidates.find((c) => c.name === name)!;

  const nina = get("Nina Taylor");
  assert.equal(nina.status, "nominated");
  assert.equal(nina.ballot_position, 2);
  assert.equal(nina.party, "Australian Labor Party");
  assert.equal(nina.bio, "Sitting member.");
  assert.equal(nina.reviewed, true);
  assert.equal(nina.website, "https://example.org/nina");
  assert.deepEqual(nina.listed_by, VEC);

  // Shortened first names match on surname, and the profile carries over under the ballot name.
  assert.equal(get("Robert Smith").bio, "Lawyer.");
  assert.equal(get("Timothy Rickwood").ballot_position, 1);
  assert.deepEqual(
    report.renamed.map((r) => [r.from, r.to, r.how]),
    [
      ["Rob Smith", "Robert Smith", "surname and first name"],
      ["Tim Rickwood", "Timothy Rickwood", "surname and first name"],
      ["Mary O'Brien", "Mary Jane O'Brien", "name"],
    ],
  );

  const kim = get("Kim Lee");
  assert.equal(kim.no_longer_listed, true);
  assert.equal(kim.bio, "Withdrew before nominations.");
  assert.deepEqual(report.notNominated.map((c) => c.name), ["Kim Lee"]);
  assert.deepEqual(report.added.map((n) => n.name), ["An Nguyen"]);

  // Ballot order within each district; flagged records sort after the nominees.
  assert.deepEqual(
    candidates.filter((c) => c.district === "Albert Park").map((c) => c.name),
    ["Robert Smith", "Nina Taylor", "An Nguyen", "Kim Lee"],
  );
});

test("an ambiguous surname is never guessed: the nominee is added and both announced records flagged", () => {
  const existing = [announced("Albert Park", "Jo Smith", "Liberal"), announced("Albert Park", "Jan Smith", "Liberal")];
  const csv = `District,Ballot Position,Candidate Name,Party\nAlbert Park,1,"SMITH, J",Liberal`;
  const { candidates, report } = mergeNominations(existing, parseNominations(csvRecords(csv), DISTRICTS, { partial: true }), VEC);
  assert.deepEqual(report.added.map((n) => n.name), ["J Smith"]);
  assert.equal(candidates.filter((c) => c.no_longer_listed).length, 2);
});

test("districts missing from a partial list keep their announced candidates untouched", () => {
  const existing = [announced("Albert Park", "Nina Taylor", "Labor"), announced("Bendigo East", "Liz Wright", "Independent")];
  const csv = `District,Ballot Position,Candidate Name,Party\nAlbert Park,1,"TAYLOR, Nina",Labor`;
  const { candidates } = mergeNominations(existing, parseNominations(csvRecords(csv), DISTRICTS, { partial: true }), VEC);
  assert.deepEqual(candidates.find((c) => c.district === "Bendigo East"), existing[1]);
});

test("re-importing the same list changes nothing", () => {
  const existing = [announced("Albert Park", "Nina Taylor", "Labor", { bio: "Sitting member." })];
  const n = parseNominations(csvRecords(LIST), DISTRICTS);
  const once = mergeNominations(existing, n, VEC).candidates;
  const twice = mergeNominations(once, n, VEC);
  assert.deepEqual(twice.candidates, once);
  assert.equal(twice.report.added.length, 0);
  assert.equal(twice.report.notNominated.length, 0);
});
