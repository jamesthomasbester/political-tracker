import { test } from "node:test";
import assert from "node:assert/strict";
import { donorKey, donorTotals, firstSentence, receiptCategory, recipientType, resolveRecipient, returnState } from "../src/lib/donations";

test("no return is 'missing', not zero", () => {
  assert.deepEqual(returnState(undefined, []), { kind: "missing" });
});

test("a nil return is distinct from a return that reports $0", () => {
  assert.deepEqual(returnState({ nil_return: 1, total_gifts: 0, donor_count: 0 }, []), { kind: "nil" });
  assert.deepEqual(returnState({ nil_return: 0, total_gifts: 0, donor_count: 0 }, []), { kind: "zero" });
});

test("named and unnamed amounts add up to the reported total", () => {
  const s = returnState({ nil_return: 0, total_gifts: 1000, donor_count: 9 }, [
    { donor: "A", date: null, value: 600 },
    { donor: "B", date: null, value: 100 },
  ]);
  assert.equal(s.kind, "gifts");
  if (s.kind === "gifts") {
    assert.equal(s.named, 700);
    assert.equal(s.unnamed, 300);
    assert.equal(s.named + s.unnamed, s.total);
  }
});

test("switching recipient scope", () => {
  const all = { member: true, party: true };
  assert.deepEqual(resolveRecipient(undefined, all), { recipient: "candidate", fellBack: false });
  assert.deepEqual(resolveRecipient("party", all), { recipient: "party", fellBack: false });
  assert.deepEqual(resolveRecipient("member", all), { recipient: "member", fellBack: false });
});

test("an unavailable recipient falls back visibly, never silently", () => {
  assert.deepEqual(resolveRecipient("party", { member: true, party: false }), { recipient: "candidate", fellBack: true });
  assert.deepEqual(resolveRecipient("member", { member: false, party: true }), { recipient: "candidate", fellBack: true });
  assert.deepEqual(resolveRecipient("nonsense", { member: true, party: true }), { recipient: "candidate", fellBack: true });
});

test("donor totals merge spelling variants and sort by amount", () => {
  const rows = donorTotals([
    { donor: "Climate 200 Pty Limited", date: "2025-01-02", value: 100 },
    { donor: "climate 200  pty limited", date: "2024-12-01", value: 50 },
    { donor: "Someone", date: null, value: 120 },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { donor: "Climate 200 Pty Limited", value: 150, gifts: 2, first: "2024-12-01" });
});

test("a return whose itemised gifts exceed its own total is flagged, not adjusted", () => {
  const s = returnState({ nil_return: 0, total_gifts: 2985, donor_count: 0 }, [
    { donor: "A", date: null, value: 1500 },
    { donor: "B", date: null, value: 1504 },
  ]);
  assert.ok(s.kind === "gifts" && s.inconsistent);
  assert.ok(s.kind === "gifts" && s.total === 2985 && s.named === 3004 && s.unnamed === 0);
});

test("duplicate-looking gifts (same donor, date and amount) are kept as separate gifts", () => {
  const rows = donorTotals([
    { donor: "Badger, Keith and Debby", date: "2022-04-14", value: 1500 },
    { donor: "Badger, Keith and Debby", date: "2022-04-14", value: 1500 },
  ]);
  assert.deepEqual([rows[0].gifts, rows[0].value], [2, 3000]);
});

test("donor keys merge spellings of one donor (real AEC examples)", () => {
  const same = (...names: string[]) => assert.equal(new Set(names.map(donorKey)).size, 1, names.join(" | "));
  same("Climate 200", "Climate 200 Pty", "CLIMATE 200 PTY LTD", "Climate 200 Pty Limited", "Climate 200 Pty Limited - Donation");
  same("Cormack Foundation Pty Ltd", "The Cormack Foundation Pty Ltd", "Cormack Foundation Pty. Ltd.");
  same("Free Enterprise Foundation, The", "The Free Enterprise Foundation");
  same("PRATT HOLDINGS PROPRIETARY LIMITED", "Pratt Holdings");
  same("Shop, Distributive & Allied Employees' Association", "SHOP DISTRIBUTIVE AND ALLIED EMPLOYEES ASSOCIATION");
  same("Pauline Hanson's One Nation Ltd", "Pauline Hanson’s One Nation");
});

test("donor keys never merge different donors", () => {
  assert.notEqual(donorKey("Coal Australia Limited"), donorKey("Coal Australia Holdings"));
  assert.notEqual(donorKey("Labor Holdings Pty Ltd"), donorKey("Labor Services & Holding Pty Ltd"));
  assert.notEqual(donorKey("Climate 200"), donorKey("Climate 2000"));
});

test("AEC return types map to recipient types", () => {
  assert.equal(recipientType("Political Party Return"), "party");
  assert.equal(recipientType("Significant Third Party Return"), "third-party");
  assert.equal(recipientType("Member of HOR Return"), "member");
  assert.equal(recipientType("Donor Return"), null);
});

test("first sentence of a Wikipedia lead skips abbreviations", () => {
  assert.equal(
    firstSentence("Mineralogy is an Australian mining company owned by Clive Palmer. The company is involved in mining."),
    "Mineralogy is an Australian mining company owned by Clive Palmer.",
  );
  assert.equal(
    firstSentence("Cormack Foundation Pty. Ltd. is an Australian investment company. Named in honour of Magnus Cormack."),
    "Cormack Foundation Pty. Ltd. is an Australian investment company.",
  );
  assert.equal(firstSentence("Founded by J. B. Were in 1840. It is old."), "Founded by J. B. Were in 1840.");
  assert.equal(firstSentence("No full stop at all"), "No full stop at all");
});

test("public funding is recognised by payer as well as receipt type (real AEC spellings)", () => {
  for (const from of ["Australian Electoral Commission", "NSW ELECTORAL COMMISSION for 00052564", "[ECQ] Electoral Commission of Queensland",
    "AEC", "ECSA", "VEC Public Funding 2026", "State Electoral Office (NSW)", "Election Funding Authority NSW"]) {
    assert.equal(receiptCategory("Other Receipt", from), "public-funding", from);
  }
  assert.equal(receiptCategory("Public Funding", "Anyone"), "public-funding");
  assert.equal(receiptCategory("Other Receipt", "Deputy Commissioner of Taxation"), "other");
  assert.equal(receiptCategory("Other Receipt", "Vecchio Holdings"), "other");
  assert.equal(receiptCategory("Donation Received", "Mineralogy Pty Ltd"), "donation");
  assert.equal(receiptCategory("Subscription", "A member"), "other");
});
