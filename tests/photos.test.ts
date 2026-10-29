import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedLicense, plainText } from "../src/lib/photos";

test("only attribution, share-alike, CC0 and public domain licences are used", () => {
  for (const ok of ["CC BY 4.0", "CC BY-SA 4.0", "CC BY 3.0 au", "CC BY-SA 2.5 au", "CC0", "Public domain"]) assert.ok(allowedLicense(ok), ok);
  for (const no of ["CC BY-NC 4.0", "CC BY-ND 4.0", "CC BY-NC-SA 2.0", "GFDL 1.2", "GODL-India", "", "All rights reserved"])
    assert.equal(allowedLicense(no), false, no);
});

test("Commons HTML metadata becomes plain text", () => {
  assert.equal(plainText('<a href="//x">Jane &amp; Co</a>\n<span>Photo</span>'), "Jane & Co Photo");
});
