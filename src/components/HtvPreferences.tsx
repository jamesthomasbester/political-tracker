import type { HtvCard } from "@/lib/htv-cards";
import type { CardPreferences } from "@/lib/state";
import { ordinal, placeScore } from "@/lib/htv-preferences";
import { party, partyAbbr } from "@/lib/format";
import { Kicker } from "./ui";

type Candidate = { name: string; party: string };

const isIndependent = (p: string) => /^independent$/i.test(p);
const label = (c: Candidate) => (isIndependent(c.party) ? "Independent" : party(c.party).short);
const abbr = (c: Candidate) => (isIndependent(c.party) ? "IND" : partyAbbr(c.party));
const surname = (name: string) => name.split(/\s+/).at(-1)!;

/** Green for a high preference, through yellow, to red for last; pale enough for the number to stay readable. */
function scale(score: number): string {
  const [from, to, t] = score >= 0.5 ? ["--pref-mid", "--pref-high", (score - 0.5) * 2] : ["--pref-low", "--pref-mid", score * 2];
  return `color-mix(in oklab, var(${to}) ${Math.round(t * 100)}%, var(${from}))`;
}

/** One row per distinct order: a candidate's cards with the same order are shown once. */
type Row = { by: string; candidate: Candidate | null; numbers: number[]; order: string[] };

function rows(prefs: CardPreferences[], cards: HtvCard[], candidates: Candidate[]): Row[] {
  const byName = new Map(candidates.map((c) => [c.name, c]));
  const registeredBy = new Map(cards.map((c) => [c.number, c.registered_by]));
  const out = new Map<string, Row>();
  for (const p of prefs.filter((p) => p.status === "complete")) {
    const key = `${p.candidate ?? registeredBy.get(p.number)}|${p.order.join("|")}`;
    const row = out.get(key);
    if (row) row.numbers.push(p.number);
    else out.set(key, { by: p.candidate ?? registeredBy.get(p.number) ?? `Card ${p.number}`, candidate: p.candidate ? (byName.get(p.candidate) ?? null) : null, numbers: [p.number], order: p.order });
  }
  // Candidates' cards in ballot order, then cards from people who aren't candidates.
  const place = (r: Row) => (r.candidate ? candidates.indexOf(r.candidate) : candidates.length);
  return [...out.values()].sort((a, b) => place(a) - place(b) || a.by.localeCompare(b.by) || a.numbers[0] - b.numbers[0]);
}

/**
 * The lower-house order each reviewed how-to-vote card recommends, as a grid: one row per card
 * (or per distinct order, where a candidate registered several), one column per candidate in
 * ballot order, and the number the card asks voters to write in each box.
 */
export function HtvPreferences({ district, prefs, cards, candidates }: { district: string; prefs: CardPreferences[]; cards: HtvCard[]; candidates: Candidate[] }) {
  const grid = rows(prefs, cards, candidates);
  const firstOnly = prefs.filter((p) => p.status === "first-only");
  if (!grid.length && !firstOnly.length) return null;
  const urls = new Map(cards.map((c) => [c.number, c.url]));
  const ofCards = (numbers: number[]) => (numbers.length === 1 ? `card ${numbers[0]}` : `cards ${numbers.join(", ")}`);
  const byName = new Map(candidates.map((c) => [c.name, c]));

  return (
    <section aria-labelledby="htv-preferences" className="border-t border-ink/80 pt-5">
      <Kicker>How-to-vote cards</Kicker>
      <h2 id="htv-preferences" className="serif mt-1 text-2xl font-semibold sm:text-3xl">Preferences on the cards for {district}</h2>
      <p className="mt-2 max-w-3xl text-ink-2">
        The order each card asks voters to number the ballot, read from the card the Victorian Electoral Commission publishes and checked by hand. Preferences
        can reflect deals between campaigns and tactics, such as putting the sitting member last, as well as shared views.
      </p>

      {grid.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full border-collapse text-sm">
            <caption className="sr-only">
              Each row is a how-to-vote card; each column is a candidate in ballot order; each cell is the number that card puts in that candidate&apos;s box.
            </caption>
            <thead>
              <tr className="border-b border-rule align-bottom">
                <th scope="col" className="py-2 pr-4 text-left font-semibold">Card from</th>
                {candidates.map((c) => (
                  <th key={c.name} scope="col" className="px-1 py-2 text-center font-normal">
                    <span className="block font-semibold">{surname(c.name)}</span>
                    <abbr className="block text-xs text-ink-2 no-underline" title={label(c)}>{abbr(c)}</abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.map((r) => (
                <tr key={`${r.by}|${r.numbers[0]}`} className="border-b border-rule">
                  <th scope="row" className="py-2 pr-4 text-left font-normal">
                    <span className="font-semibold">{r.by}</span>{" "}
                    <span className="text-xs text-ink-2">
                      {r.candidate ? label(r.candidate) : "Not a candidate"} · {r.numbers.length === 1 ? "card" : "cards"}{" "}
                      {r.numbers.map((n, i) => (
                        <span key={n}>
                          {i > 0 && ", "}
                          <a className="link" href={urls.get(n)} data-track="outbound" data-track-label="vec-htv-card" aria-label={`Card ${n} (opens the VEC's copy)`}>
                            {n}
                          </a>
                        </span>
                      ))}
                    </span>
                  </th>
                  {candidates.map((c) => {
                    const place = r.order.indexOf(c.name) + 1;
                    const own = r.candidate?.name === c.name;
                    const score = placeScore(r.order, c.name, r.candidate?.name ?? null);
                    return (
                      <td
                        key={c.name}
                        className={`px-1 py-2 text-center tabular ${own ? "font-semibold ring-1 ring-ink ring-inset" : ""}`}
                        style={score !== null ? { background: scale(score) } : undefined}
                        title={`${r.by}'s card puts ${c.name} ${ordinal(place, candidates.length)}`}
                      >
                        {place || "–"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {grid.length > 0 && (
        <p className="mt-2 text-xs text-ink-2">Green cells are high preferences, through yellow, to red for last. A card&apos;s own candidate is outlined.</p>
      )}

      {grid.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-ink-2 hover:text-ink">Each card&apos;s order as a list</summary>
          <ul className="mt-2 space-y-2">
            {grid.map((r) => (
              <li key={`${r.by}|${r.numbers[0]}`}>
                <span className="font-semibold">{r.by}</span> <span className="text-ink-2">({ofCards(r.numbers)})</span>:{" "}
                {r.order.map((name, i) => (
                  <span key={name}>
                    {i > 0 && ", "}
                    {i + 1}&nbsp;{name} ({byName.get(name) ? label(byName.get(name)!) : "?"})
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </details>
      )}

      {firstOnly.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm text-ink-2">
          {[...new Set(firstOnly.map((p) => p.order[0]))].map((name) => {
            const theirs = firstOnly.filter((p) => p.order[0] === name).map((p) => p.number);
            return (
              <li key={name}>
                {theirs.length === 1 ? "Card" : "Cards"}{" "}
                {theirs.map((n, i) => (
                  <span key={n}>
                    {i > 0 && ", "}
                    <a className="link" href={urls.get(n)} data-track="outbound" data-track-label="vec-htv-card">{n}</a>
                  </span>
                ))}{" "}
                {theirs.length === 1 ? "gives" : "give"} only a 1, to {name}, and {theirs.length === 1 ? "leaves" : "leave"} the other boxes to the voter.
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
