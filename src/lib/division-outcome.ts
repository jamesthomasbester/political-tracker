/**
 * What a division actually decided, as a short label.
 *
 * Aye winning doesn't always mean a bill passed: the vote may be on an amendment, a reading or a
 * procedural motion, and on some questions ("that the words stand") Aye means rejecting a change.
 * So the label comes only from the question recorded in the chamber. When that can't be read, it
 * says which side had the majority and nothing more.
 */
export type DivisionOutcome = {
  /** e.g. "Mackellar amendment defeated" */
  label: string;
  /** The label with the count, e.g. "Mackellar amendment defeated, 8–101" */
  full: string;
  kind: "amendment" | "reading" | "bill" | "motion" | "procedural" | "unclear";
};

/**
 * The question actually voted on: the last one put in the recorded text, with the sentence before
 * it for context. Null if the text was cut short, or the last question was settled without a
 * division, because then the one that went to a vote isn't in the text.
 */
function lastQuestion(text: string): { question: string; before: string } | null {
  if (/text truncated/i.test(text)) return null;
  // The text of an amendment follows the question and can contain anything, so it's cut off first.
  const flat = text.split(/\n\s*(?:_|\(1\)|At the end of)/)[0].replace(/\s+/g, " ");
  // "that" is sometimes left out: "The question is the amendment moved by ... be agreed to."
  const last = [...flat.matchAll(/question (?:now |before the \w+ )?is (?:that )?([^.]*?)(?:\.|$)/gi)].at(-1);
  if (!last) return null;
  const after = flat.slice(last.index + last[0].length);
  if (/question (?:agreed to|negatived|resolved)/i.test(after)) return null;
  // The last complete sentence: the words just before the match are the start of the question's own ("The immediate").
  const before = flat.slice(0, last.index).split(/(?<=[.?!])\s+/).filter((s) => /[.?!]$/.test(s)).at(-1) ?? "";
  return { question: last[1].trim(), before };
}

const NAME = "[A-Z][\\w'’-]*(?: [A-Z][\\w'’-]*)*";
// Case matters in these: a capital is what marks the end of a name ("Senator Waters be agreed to").
const MOVED_BY = new RegExp(`[Aa]mendments? (?:(?:moved|circulated) )?by (?:the )?(?:(?:honourable |hon\\.? )?member for (${NAME})|Senator (${NAME})|([Gg]overnment|[Oo]pposition)|(${NAME}))`);
const OWN = /\b([Gg]overnment|[Oo]pposition)(?:'s)? (?:\w+ )?amendments?\b/;
const SENATORS = new RegExp(`Senator (${NAME})'s (?:\\w+ )?(?:\\([^)]*\\)[, ]*)*amendments?\\b`);
const capitalise = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * Who moved an amendment, only where the text ties the name to the amendment itself: a name
 * elsewhere in the sentence may be someone else's, and a wrong name is worse than none.
 */
function amendmentMover(question: string, before: string): string | null {
  // An amendment to someone else's amendment names two people.
  if (/amendments?\b.*\bto\b.*\bamendments?\b/i.test(question)) return null;
  for (const text of [question, before]) {
    const moved = text.match(MOVED_BY);
    if (moved) {
      if (moved[1]) return moved[1];
      if (moved[2]) return `Senator ${moved[2]}'s`;
      if (moved[3]) return capitalise(moved[3].toLowerCase());
      // An office rather than a name ("the Deputy Leader") doesn't say whose amendment it was.
      if (/^(?:Deputy|Leader|Manager|Assistant)\b/.test(moved[4])) return null;
      return moved[4].startsWith("Minister ") ? `${moved[4]}'s` : moved[4];
    }
    const own = text.match(OWN);
    if (own) return capitalise(own[1].toLowerCase());
    const senator = text.match(SENATORS);
    if (senator) return `Senator ${senator[1]}'s`;
  }
  return null;
}

export function divisionOutcome(d: { name: string; summary?: string | null; edited?: number | null; aye_votes: number | null; no_votes: number | null }): DivisionOutcome {
  const aye = d.aye_votes ?? 0;
  const no = d.no_votes ?? 0;
  const count = `${aye}–${no}`;
  const make = (label: string, kind: DivisionOutcome["kind"]): DivisionOutcome => ({ label, full: `${label}, ${count}`, kind });

  if (aye === no) return make("Tied vote", "unclear");
  const carried = aye > no;
  const verb = carried ? "agreed to" : "defeated";
  const neutral = make(carried ? "Ayes in the majority" : "Noes in the majority", "unclear");

  // Summaries written by They Vote For You contributors don't record the question.
  const found = !d.edited && d.summary ? lastQuestion(d.summary) : null;
  if (found) {
    const { question: q, before } = found;
    // A question that is only ever put the other way round, or an amendment to an amendment: don't guess.
    if (/stand part|stand as printed|disagreed to|be not agreed|be amended|amendment be amended/i.test(q)) return neutral;

    if (/\bamendments?\b/i.test(q) && /\bbe agreed to\b/i.test(q) && !/\bas amended\b/i.test(q)) {
      const plural = /\bamendments\b/i.test(q) ? "amendments" : "amendment";
      const mover = amendmentMover(q, before);
      return make(mover ? `${mover} ${plural} ${verb}` : `${plural[0].toUpperCase()}${plural.slice(1)} ${verb}`, "amendment");
    }
    if (/\bbe (?:now )?read a second time\b/i.test(q)) return make(`Second reading ${verb}`, "reading");
    if (/\bbe (?:now )?read a third time\b/i.test(q)) return make(`Third reading ${verb}`, "reading");
    if (/\bbill\b.*\bbe agreed to\b/i.test(q) && !/\bmotion\b/i.test(q)) return make(`Bill${/as amended/i.test(q) ? " as amended" : ""} ${verb}`, "bill");
    if (/^the (?:question|motion) be (?:now )?put\b|^the debate be adjourned|no longer be heard|be no longer heard/i.test(q)) {
      return make(`Procedural motion ${verb}`, "procedural");
    }
    if (/\bbe agreed to\b/i.test(q) && /\b(?:motion|notices?)\b/i.test(q) && !/\bas amended\b/i.test(q)) return make(`Motion ${verb}`, "motion");
  }

  // Titles can settle a reading, where they say that's what the vote was. A bare "Second Reading" doesn't:
  // amendments are voted on at that stage too. A third reading is never a vote on anything else.
  if (/(?:;|\s-)\s*third reading(?:\s*-\s*(?:pass the bill|read a third time))?\s*$/i.test(d.name)) return make(`Third reading ${verb}`, "reading");
  if (/second reading\s*-\s*(?:agree with (?:the )?(?:bill'?s? )?main idea|read a second time)\s*$/i.test(d.name)) return make(`Second reading ${verb}`, "reading");
  return neutral;
}
