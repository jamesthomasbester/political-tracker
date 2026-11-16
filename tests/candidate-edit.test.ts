import { test } from "node:test";
import assert from "node:assert/strict";
import { applyProfile, formatSources, mergeListed, parsePermission, parseSources, photoFileName, type Candidate } from "../src/lib/candidate-edit";

const base: Candidate = {
  district: "Hawthorn",
  name: "Jo Citizen",
  party: "Independent",
  status: "announced",
  website: "https://jo.example",
  bio: null,
  sources: [],
  reviewed: false,
  listed_by: { label: "Tally Room", url: "https://tallyroom.example" },
};
const edit = { website: "https://jo.example", bio: "", sources: "", reviewed: false };

test("a summary and its sources are saved", () => {
  const { candidate } = applyProfile(base, { ...edit, bio: "  Local councillor.  ", sources: "VEC | https://vec.example/x\n\nCampaign | https://jo.example/about", reviewed: true });
  assert.equal(candidate?.bio, "Local councillor.");
  assert.deepEqual(candidate?.sources.map((s) => s.label), ["VEC", "Campaign"]);
  assert.equal(candidate?.reviewed, true);
});

test("a summary without a source is refused", () => {
  assert.match(applyProfile(base, { ...edit, bio: "Local councillor." }).error ?? "", /source/);
});

test("nothing can be marked reviewed without a summary", () => {
  assert.match(applyProfile(base, { ...edit, reviewed: true }).error ?? "", /reviewed/);
});

test("over-long summaries are refused", () => {
  assert.match(applyProfile(base, { ...edit, bio: "x".repeat(801), sources: "A | https://a.example" }).error ?? "", /800/);
});

test("the campaign website can be changed or removed, but only to a web address", () => {
  assert.equal(applyProfile(base, { ...edit, website: "" }).candidate?.website, null);
  assert.equal(applyProfile(base, { ...edit, website: "https://new.example/" }).candidate?.website, "https://new.example/");
  for (const bad of ["javascript:alert(1)", "jo.example", "ftp://jo.example"]) {
    assert.ok(applyProfile(base, { ...edit, website: bad }).error, bad);
  }
});

test("saving without changes doesn't rewrite stored addresses", () => {
  const stored = { ...base, bio: "Bio.", website: "https://jo.example", sources: [{ label: "VEC", url: "https://vec.example", accessed: "2026-10-29" }] };
  const { candidate } = applyProfile(stored, { website: "https://jo.example", bio: "Bio.", sources: formatSources(stored.sources), reviewed: false });
  assert.deepEqual(candidate, stored);
});

test("a source in the wrong shape is reported", () => {
  assert.match(parseSources("just some text").error ?? "", /Couldn't read: just some text/);
  assert.match(parseSources("Label | javascript:alert(1)").error ?? "", /Couldn't read/);
  assert.ok(parseSources("Label with | a bar | https://a.example").sources[0].label.includes("|"));
});

test("a photo needs a full permission record", () => {
  assert.ok(parsePermission({ from: "Jo Citizen", date: "2026-11-01", note: "Email to support@" }).permission);
  assert.ok(parsePermission({ from: "", date: "2026-11-01", note: "Email" }).error);
  assert.ok(parsePermission({ from: "Jo", date: "", note: "Email" }).error);
  assert.ok(parsePermission({ from: "Jo", date: "2026-11-01", note: " " }).error);
});

const listing = { district: "Hawthorn", name: "Jo Citizen", party: "Greens", website: "https://listed.example", listed_by: { label: "Tally Room", url: "https://t.example", accessed: "2026-11-02" } };

test("a refresh keeps hand edits, including a removed website and a photo", () => {
  const photo = { file: "/candidates/jo.webp", credit: "Supplied by the candidate", permission: { from: "Jo", date: "2026-11-01", note: "Email" } };
  const merged = mergeListed({ ...base, website: null, bio: "Bio.", reviewed: true, photo }, listing);
  assert.equal(merged.website, null);
  assert.equal(merged.bio, "Bio.");
  assert.equal(merged.reviewed, true);
  assert.deepEqual(merged.photo, photo);
  assert.equal(merged.party, "Greens");
});

test("a new candidate takes the listed website, with no empty photo field", () => {
  const merged = mergeListed(undefined, listing);
  assert.equal(merged.website, "https://listed.example");
  assert.equal("photo" in merged, false);
});

test("photo file names are safe and change with the image", () => {
  assert.equal(photoFileName("Albert Park", "Sinéad O’Brien", "abcdef1234"), "albert-park-sine-ad-o-brien-abcdef12.webp");
});
