import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { inkVisible, orderFromNumbers, ordinal, parseBbox, placeScore, readPreferences, type Page, type Word } from "../src/lib/htv-preferences";

// Eureka's ballot, as we hold the names ("Given Surname"), in ballot order.
const EUREKA = ["Belinda Zivkovic", "Sam McColl", "Michaela Settle", "Andy Raven", "Ian Maxwell Harkness", "Wendy Morrison", "Paul Ballinger", "Emma Muir", "Steven Venditti-Taylor"];
const eureka = () => parseBbox(fs.readFileSync("tests/fixtures/htv-eureka.xml", "utf8"));

test("a card's numbers are read beside the candidates' ballot names", () => {
  const r = readPreferences(eureka(), EUREKA);
  assert.equal(r.status, "complete");
  assert.deepEqual(r.order, [
    "Belinda Zivkovic", "Wendy Morrison", "Sam McColl", "Andy Raven", "Steven Venditti-Taylor", "Ian Maxwell Harkness", "Michaela Settle", "Emma Muir", "Paul Ballinger",
  ]);
  assert.deepEqual(r.issues, []);
});

test("a candidate missing from the ballot list, or a number missing from the card, is never filled in", () => {
  // Someone on the ballot but not on the card: the order isn't complete.
  const r = readPreferences(eureka(), [...EUREKA, "Jane Citizen"]);
  assert.equal(r.status, "partial");
  assert.match(r.issues.join(), /No number read for Jane Citizen/);

  // Numbers drawn as images: names but no numbers.
  const noNumbers = eureka().map((p) => p.filter((w) => !/^\d+$/.test(w.text)));
  assert.equal(readPreferences(noNumbers, EUREKA).status, "unreadable");

  // A card for other districts.
  assert.equal(readPreferences(eureka(), ["Nina Taylor", "Georgie Dragwidge"]).status, "not-on-card");
});

const w = (text: string, x0: number, y0: number, width = 30, height = 8): Word => ({ text, x0, y0, x1: x0 + width, y1: y0 + height });

test("repeated or doubled numbers are flagged, and a card with only its 1 readable is left for checking", () => {
  const ballot = ["Ann Lee", "Bob Day"];
  const card = (a: string, b: string | null): Page[] => [
    [w(a, 10, 100, 5), w("LEE,", 30, 100), w("Ann", 62, 100), ...(b ? [w(b, 10, 120, 5)] : []), w("DAY,", 30, 120), w("Bob", 62, 120)],
  ];
  assert.deepEqual(readPreferences(card("1", "2"), ballot).order, ["Ann Lee", "Bob Day"]);
  const twice = readPreferences(card("1", "1"), ballot);
  assert.equal(twice.status, "partial");
  assert.match(twice.issues.join(), /both numbered 1/);
  // Only the 1 read: the other numbers may be images, so it's for checking by hand.
  const first = readPreferences(card("1", null), ballot);
  assert.equal(first.status, "partial");
  assert.match(first.issues.join(), /Only the 1/);
});

test("names written 'Given SURNAME' are found when the ballot form isn't on the card", () => {
  const ballot = ["Ann Lee", "Bob Day"];
  const page: Page = [w("2", 10, 100, 5), w("Ann", 30, 100), w("LEE", 62, 100), w("1", 10, 120, 5), w("Bob", 30, 120), w("DAY", 62, 120)];
  assert.deepEqual(readPreferences([page], ballot).order, ["Bob Day", "Ann Lee"]);
});

test("numbers typed by hand must be a full order or a single 1", () => {
  const names = ["Ann Lee", "Bob Day", "Cy Ng"];
  assert.deepEqual(orderFromNumbers(names, ["2", "3", "1"]), { status: "complete", order: ["Cy Ng", "Ann Lee", "Bob Day"] });
  assert.deepEqual(orderFromNumbers(names, ["", "1", ""]), { status: "first-only", order: ["Bob Day"] });
  assert.match((orderFromNumbers(names, ["1", "2", ""]) as { error: string }).error, /Number every box/);
  assert.match((orderFromNumbers(names, ["1", "1", "3"]) as { error: string }).error, /1 to 3/);
  assert.match((orderFromNumbers(names, ["1", "x", "3"]) as { error: string }).error, /whole numbers/);
});

test("a place in an order as a score, and as words", () => {
  const order = ["Own", "B", "C", "D"];
  assert.equal(placeScore(order, "B", "Own"), 1);
  assert.equal(placeScore(order, "C", "Own"), 0.5);
  assert.equal(placeScore(order, "D", "Own"), 0);
  assert.equal(placeScore(order, "Own", "Own"), null);
  // A non-candidate's card: every place counts.
  assert.equal(placeScore(order, "Own", null), 1);
  assert.equal(ordinal(2, 9), "2nd");
  assert.equal(ordinal(3, 9), "3rd");
  assert.equal(ordinal(11, 12), "11th");
  assert.equal(ordinal(9, 9), "last");
});

test("a number hidden under artwork is flat; a printed one has ink", () => {
  assert.equal(inkVisible(new Uint8Array([241, 241, 241, 241])), false);
  assert.equal(inkVisible(new Uint8Array([241, 32, 200, 241])), true);
});
