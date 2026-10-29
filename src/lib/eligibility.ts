/**
 * Local methodology for "could have voted".
 *
 * v2 (preferred): a member's periods of service in a chamber come from
 * OpenAustralia's hand-maintained record of every term (start and end dates,
 * compiled from the Parliamentary Handbook), minus any time as Speaker, who
 * presides and has only a casting vote.
 *
 * v1 (fallback, for anyone with no recorded terms): periods of service are
 * inferred from their own recorded votes. Consecutive votes up to MAX_GAP_DAYS
 * apart belong to one span; a longer gap (losing a seat and returning later,
 * or serving as Speaker) splits the span. This understates absence rather
 * than overstating it.
 *
 * A division counts as one they didn't vote in only if it falls inside a span.
 */
export const MAX_GAP_DAYS = 180;
export const ELIGIBILITY_METHOD =
  "v2: terms of service from OpenAustralia, minus time as Speaker; v1 fallback infers service from recorded votes (gaps over 180 days end a period)";

export type Span = { from: string; to: string };
/** A dated period; `to` is null while it is still current. */
export type Term = { from: string; to: string | null };
export type ServiceBasis = "official" | "inferred";

const OPEN_END = "9999-12-31";
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
const shift = (date: string, n: number) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);

/** Periods of service from the dates a member voted (any order, duplicates allowed). */
export function serviceSpans(voteDates: string[], maxGapDays = MAX_GAP_DAYS): Span[] {
  const sorted = [...new Set(voteDates)].sort();
  const spans: Span[] = [];
  for (const d of sorted) {
    const last = spans[spans.length - 1];
    if (last && days(last.to, d) <= maxGapDays) last.to = d;
    else spans.push({ from: d, to: d });
  }
  return spans;
}

/** Terms as spans, with every excluded period (both end days included) cut out. */
export function termSpans(terms: Term[], excluded: Term[] = []): Span[] {
  let spans: Span[] = terms.map((t) => ({ from: t.from, to: t.to ?? OPEN_END }));
  for (const x of excluded) {
    const xFrom = x.from;
    const xTo = x.to ?? OPEN_END;
    spans = spans.flatMap((s) => {
      if (xTo < s.from || xFrom > s.to) return [s];
      const parts: Span[] = [];
      if (xFrom > s.from) parts.push({ from: s.from, to: shift(xFrom, -1) });
      if (xTo < s.to) parts.push({ from: shift(xTo, 1), to: s.to });
      return parts;
    });
  }
  return spans.sort((a, b) => a.from.localeCompare(b.from));
}

/**
 * Service in one chamber: recorded terms when there are any (v2), otherwise
 * inferred from recorded votes (v1). `basis` says which was used.
 */
export function chamberService(terms: Term[], presiding: Term[], voteDates: string[]): { spans: Span[]; basis: ServiceBasis } {
  if (terms.length) return { spans: termSpans(terms, presiding), basis: "official" };
  return { spans: serviceSpans(voteDates), basis: "inferred" };
}

export function withinService(date: string, spans: Span[]): boolean {
  return spans.some((s) => date >= s.from && date <= s.to);
}
