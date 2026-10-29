import { test } from "node:test";
import assert from "node:assert/strict";
import { divisionKind, splitDivisionName } from "../src/lib/format";

test("a bill whose name contains 'Amendment' is not flagged as an amendment vote", () => {
  assert.equal(divisionKind("Bills — Online Safety Amendment (Digital Duty of Care) Bill 2026; Third Reading"), null);
});

test("amendment stages are flagged, in both title styles", () => {
  assert.equal(divisionKind("Bills — Housing Bill 2026; Consideration in Detail; Amendments")?.label, "Amendment");
  assert.equal(divisionKind("Fair Work Amendment Bill 2017 - Second Reading - Amendment to allow casuals")?.label, "Amendment");
});

test("procedural motions are flagged", () => {
  assert.equal(divisionKind("Motions — Suspension of Standing and Sessional Orders")?.label, "Procedural motion");
  assert.equal(divisionKind("Business — Rearrangement")?.label, "Procedural motion");
});

test("the short heading is the official title's own wording", () => {
  assert.deepEqual(splitDivisionName("Bills — Online Safety Amendment (Digital Duty of Care) Bill 2026; Third Reading"), {
    title: "Online Safety Amendment (Digital Duty of Care) Bill 2026",
    stage: "Third Reading",
  });
});

test("older ' - ' titles split into the bill name and the stage", () => {
  assert.deepEqual(
    splitDivisionName("Australian Naval Nuclear Power Safety Bill 2024 and another - Committee of the Whole - Nuclear safety duties"),
    { title: "Australian Naval Nuclear Power Safety Bill 2024 and another", stage: "Committee of the Whole - Nuclear safety duties" },
  );
});
