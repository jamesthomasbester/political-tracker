import { test } from "node:test";
import assert from "node:assert/strict";
import { isSameMember, parseContact, parseContactLinks, telHref } from "../src/lib/state-contacts";

test("social networks are named and anything else is a website", () => {
  assert.deepEqual(parseContactLinks("http://www.jacintaallan.com, http://twitter.com/JacintaAllanMP, https://www.facebook.com/x"), [
    { label: "Website", url: "http://www.jacintaallan.com/" },
    { label: "X (Twitter)", url: "http://twitter.com/JacintaAllanMP" },
    { label: "Facebook", url: "https://www.facebook.com/x" },
  ]);
});

test("links that aren't web addresses are dropped", () => {
  assert.deepEqual(parseContactLinks("javascript:alert(1), not a url, , mailto:a@b.c"), []);
});

test("a row becomes a tidy contact", () => {
  const contact = parseContact({
    EOAddress: " 140 Mollison Street, Bendigo, VIC, 3550 ",
    POAddress: "",
    Phone: "03 5443 2144",
    Email: "Tim.Richardson@Parliament.vic.gov.au",
    Web: "",
    LastUpdated: "28/08/2026",
  });
  assert.equal(contact.address, "140 Mollison Street, Bendigo, VIC, 3550");
  assert.equal(contact.postal, null);
  assert.equal(contact.email, "tim.richardson@parliament.vic.gov.au");
  assert.equal(contact.updated, "2026-08-28");
});

test("a contact only matches its sitting member", () => {
  assert.equal(isSameMember("Liliana D’Ambrosio", "D'Ambrosio"), true);
  assert.equal(isSameMember("Jacinta Allan", "Pesutto"), false);
  assert.equal(isSameMember(null, "Allan"), false);
  assert.equal(isSameMember("Jacinta Allan", " "), false);
});

test("phone numbers become dialable links", () => {
  assert.equal(telHref("(03) 9827 6655"), "tel:0398276655");
});
