import { test } from "node:test";
import assert from "node:assert/strict";
import { divisionOutcome } from "../src/lib/division-outcome";

const raw = (summary: string, aye: number, no: number, name = "Bills — Example Bill 2026; Consideration in Detail") => ({ name, summary, edited: 0, aye_votes: aye, no_votes: no });

test("an amendment is named as an amendment, with its mover and count", () => {
  const o = divisionOutcome(raw("Milton Dick\n\nThe question now is that the amendments circulated by the member for Mackellar be agreed to.\n\n_Member for Mackellar's circulated amendments—_\n\n(1) Schedule 2", 9, 73));
  assert.equal(o.label, "Mackellar amendments defeated");
  assert.equal(o.full, "Mackellar amendments defeated, 9–73");
  assert.equal(o.kind, "amendment");
});

test("the question voted on is the last one put, not an earlier one that was settled", () => {
  const summary =
    "The honourable member for Mackellar has moved as an amendment to that amendment. The immediate question is that the amendment moved by the honourable member for Mackellar be agreed to.\n\nQuestion negatived.\n\nMilton Dick\n\nThe question is the amendment moved by the honourable member for Lindsay be agreed to.\n";
  assert.equal(divisionOutcome(raw(summary, 40, 96)).label, "Lindsay amendment defeated");
});

test("a question put after the text of an earlier amendment is the one voted on", () => {
  const summary =
    "The question now is that the amendments circulated by the member for Mackellar be agreed to.\n\n_Member for Mackellar's circulated amendments—_\n\n(1) Schedule 2, item 8\n\nDebate continued.\n\nMilton Dick\n\nThe question is the amendment moved by the honourable member for Kooyong be agreed to.\n";
  assert.equal(divisionOutcome(raw(summary, 8, 101)).full, "Kooyong amendment defeated, 8–101");
});

test("a question settled without a division, with no later question, gives no label from it", () => {
  assert.equal(divisionOutcome(raw("The question is that the bill be read a second time.\n\nQuestion agreed to.\n\nDebate continued.", 40, 96)).kind, "unclear");
});

test("names are only used where they're tied to the amendment", () => {
  assert.equal(divisionOutcome(raw("Senator Lines thanked the government. The question is that the amendments on sheet 4142 be agreed to.", 5, 40)).label, "Amendments defeated");
  assert.equal(divisionOutcome(raw("The question is that the amendment moved by Senator Waters be agreed to.", 5, 40)).label, "Senator Waters's amendment defeated");
  assert.equal(divisionOutcome(raw("I will now deal with amendments circulated by the Jacqui Lambie Network. The question is that the amendments on sheets 4181 be agreed to.", 5, 40)).label, "Jacqui Lambie Network amendments defeated");
  assert.equal(divisionOutcome(raw("The question is that opposition amendments on sheet 3982 be agreed to.", 40, 5)).label, "Opposition amendments agreed to");
  assert.equal(divisionOutcome(raw("The question is that One Nation's amendments on sheet 3896 to Senator David Pocock's amendments be agreed to.", 5, 40)).label, "Amendments defeated");
});

test("questions put the other way round, and cut-off text, never get a confident label", () => {
  assert.equal(divisionOutcome(raw("The question is that schedule 1 stand as printed.", 40, 5)).label, "Ayes in the majority");
  assert.equal(divisionOutcome(raw("The question is that the words proposed to be omitted stand part of the question.", 5, 40)).label, "Noes in the majority");
  assert.equal(divisionOutcome(raw("The question is that the amendment be agreed to. Long debate text truncated.", 5, 40)).kind, "unclear");
});

test("readings, the bill itself and motions", () => {
  assert.equal(divisionOutcome(raw("The question is that the bill be now read a third time.", 96, 38)).label, "Third reading agreed to");
  assert.equal(divisionOutcome(raw("The question now is that the bill be read a second time.", 96, 38)).label, "Second reading agreed to");
  assert.equal(divisionOutcome(raw("The question now is that this bill, as amended, be agreed to.", 96, 37)).label, "Bill as amended agreed to");
  assert.equal(divisionOutcome(raw("The question is that the motion moved by Senator McGrath be agreed to.", 17, 29)).label, "Motion defeated");
  assert.equal(divisionOutcome(raw("The question is that the question be now put.", 40, 20)).kind, "procedural");
});

test("summaries written by people don't record the question, so only clear titles are labelled", () => {
  const edited = { summary: "The majority agreed to it.", edited: 1, aye_votes: 40, no_votes: 30 };
  assert.equal(divisionOutcome({ ...edited, name: "Bills — Example Bill 2026 - Third Reading - Pass the bill" }).label, "Third reading agreed to");
  assert.equal(divisionOutcome({ ...edited, name: "Bills — Example Bill 2026 - Second Reading - Agree with the bill's main idea" }).label, "Second reading agreed to");
  // Amendments are voted on at the second reading stage too.
  assert.equal(divisionOutcome({ ...edited, name: "Bills — Example Bill 2026; Second Reading" }).label, "Ayes in the majority");
});

test("a tie is reported as a tie, and missing counts don't crash", () => {
  assert.equal(divisionOutcome(raw("The question is that the bill be now read a third time.", 30, 30)).label, "Tied vote");
  assert.equal(divisionOutcome({ name: "Motions — Example", summary: null, edited: 0, aye_votes: null, no_votes: null }).full, "Tied vote, 0–0");
});

test("the Domestic Gas Reservation Bill vote the audit flagged", () => {
  const o = divisionOutcome(raw("The question now is the amendments circulated by the honourable member for Mackellar be agreed to.\n\nMember for Mackellar's circulated amendments—\n\n(1) Schedule 1\n\nMilton Dick\n\nThe question is the amendment moved by the honourable member for Mackellar be agreed to.\n", 8, 101, "Bills — Domestic Gas Reservation Bill 2026; Consideration in Detail"));
  assert.equal(o.full, "Mackellar amendment defeated, 8–101");
});
