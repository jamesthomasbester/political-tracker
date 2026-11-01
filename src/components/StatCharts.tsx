import { party, partyName, pct } from "@/lib/format";
import type { Agreement, Participation, SeatGroup } from "@/lib/statistics";
import { BANDS, bandIndex, DataTable, partyColor } from "./viz";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-AU")} ${n === 1 ? one : many}`;

/** One dot per seat, grouped by party family, with a legend that doubles as direct labels. */
export function SeatDots({ groups, caption }: { groups: SeatGroup[]; caption: string }) {
  const total = groups.reduce((s, g) => s + g.seats, 0);
  return (
    <figure>
      <ol className="flex flex-wrap gap-[3px]" aria-label={caption}>
        {groups.flatMap((g) =>
          g.parties.flatMap((p) =>
            Array.from({ length: p.seats }, (_, i) => (
              <li
                key={`${p.name}-${i}`}
                className="size-3.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
                style={{ background: g.color }}
                tabIndex={i === 0 ? 0 : -1}
                data-tip={`${partyName(p.name)}\n${plural(p.seats, "seat")}`}
              >
                <span className="sr-only">{i === 0 ? `${partyName(p.name)}: ${plural(p.seats, "seat")}` : ""}</span>
              </li>
            )),
          ),
        )}
      </ol>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {groups.map((g) => (
          <li key={g.key} className="inline-flex items-center gap-1.5">
            <span className="inline-block size-3 rounded-full" style={{ background: g.color }} aria-hidden />
            <span>{g.label}</span>
            <span className="font-semibold tabular">{g.seats}</span>
          </li>
        ))}
      </ul>
      <DataTable summary="Show as a table">
        <table className="w-full max-w-md text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line text-left text-ink-2">
              <th className="py-1 font-semibold">Party</th>
              <th className="py-1 text-right font-semibold">Seats</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {groups.flatMap((g) =>
              g.parties.map((p) => (
                <tr key={p.name} className="border-b border-line">
                  <td className="py-1">{partyName(p.name)}</td>
                  <td className="py-1 text-right">{p.seats}</td>
                </tr>
              )),
            )}
            <tr>
              <td className="py-1 font-semibold">Total</td>
              <td className="py-1 text-right font-semibold">{total}</td>
            </tr>
          </tbody>
        </table>
      </DataTable>
    </figure>
  );
}

/** "With the party" as a percentage that never rounds up to 100% when anyone voted against. */
export function withShare(withVotes: number, votes: number) {
  if (votes === 0) return "—";
  if (withVotes === votes) return "100%";
  return `${(Math.floor((withVotes / votes) * 1000) / 10).toFixed(1)}%`;
}

const RANGES = ["0–5%", "5–15%", "15–40%", "40–60%", "60–85%", "85–95%", "95–100%"];

/** Party-by-party grid: how often the two parties' majorities voted the same way. Uses the site's agreement scale. */
export function AgreementGrid({ data, caption }: { data: Agreement; caption: string }) {
  const cell = (a: string, b: string) => data.cells.find((c) => c.a === a && c.b === b)!;
  const short = (n: string) => party(n).short;
  return (
    <figure>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-[2px] text-sm" aria-label={caption}>
          <thead>
            <tr>
              <td />
              {data.parties.map((p) => (
                <th key={p} scope="col" className="w-14 px-1 pb-1 text-center align-bottom sm:w-20 text-xs font-semibold text-ink-2">
                  {short(p)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.parties.map((a) => (
              <tr key={a}>
                <th scope="row" className="pr-3 text-left text-xs font-semibold whitespace-nowrap text-ink-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block size-2.5 rounded-full" style={{ background: partyColor(a) }} aria-hidden />
                    {short(a)}
                  </span>
                </th>
                {data.parties.map((b) => {
                  if (a === b)
                    return (
                      <td key={b} className="h-11 rounded bg-grid text-center text-xs text-ink-2">
                        <span aria-label="Same party">—</span>
                      </td>
                    );
                  const c = cell(a, b);
                  const share = c.both ? (c.same / c.both) * 100 : null;
                  return (
                    <td
                      key={b}
                      tabIndex={0}
                      className="h-11 rounded text-center outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      style={{ background: share === null ? "var(--grid)" : BANDS[bandIndex(share)].color }}
                      data-tip={
                        share === null
                          ? `${short(a)} and ${short(b)}\nNo divisions with both voting`
                          : `${short(a)} and ${short(b)}\nVoted the same way in ${plural(c.same, "division")} of ${c.both.toLocaleString("en-AU")} (${Math.round(share)}%)`
                      }
                    >
                      <span className="rounded bg-surface px-1.5 py-0.5 text-xs font-semibold tabular">
                        {share === null ? "—" : pct(share)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul
        className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2"
        aria-label="Colour key: share of divisions voting the same way"
      >
        {BANDS.map((b, i) => (
          <li key={b.key} className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm" style={{ background: b.color }} aria-hidden />
            {RANGES[i]}
          </li>
        ))}
      </ul>
      <DataTable summary="Show as a table">
        <table className="w-full max-w-xl text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line text-left text-ink-2">
              <th className="py-1 font-semibold">Parties</th>
              <th className="py-1 text-right font-semibold">Same way</th>
              <th className="py-1 text-right font-semibold">Divisions</th>
              <th className="py-1 text-right font-semibold">Share</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {data.cells
              .filter((c) => data.parties.indexOf(c.a) < data.parties.indexOf(c.b))
              .map((c) => (
                <tr key={`${c.a}|${c.b}`} className="border-b border-line">
                  <td className="py-1">
                    {short(c.a)} and {short(c.b)}
                  </td>
                  <td className="py-1 text-right">{c.same}</td>
                  <td className="py-1 text-right">{c.both}</td>
                  <td className="py-1 text-right">{c.both ? pct((c.same / c.both) * 100) : "—"}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </DataTable>
    </figure>
  );
}

type Row = { key: string; label: string; color: string; members: Participation[] };

/** Group members into rows: each party with at least two members, then independents, then everyone else. */
export function participationRows(members: Participation[]): Row[] {
  const byParty = new Map<string, Participation[]>();
  for (const m of members) byParty.set(m.party, [...(byParty.get(m.party) ?? []), m]);
  const rows: Row[] = [];
  const rest: Participation[] = [];
  for (const [name, ms] of [...byParty].sort((a, b) => b[1].length - a[1].length)) {
    if (/independent/i.test(name)) continue;
    if (ms.length >= 2 && !/^(SPK|PRES|DPRES)$/.test(name))
      rows.push({ key: name, label: party(name).short, color: partyColor(name), members: ms });
    else rest.push(...ms);
  }
  const independents = members.filter((m) => /independent/i.test(m.party));
  if (independents.length)
    rows.push({ key: "independent", label: "Independents", color: "var(--party-independent)", members: independents });
  if (rest.length) rows.push({ key: "other", label: "Others", color: "var(--party-other)", members: rest });
  return rows;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** A dot per member on a 0–100% scale, one row per party, with each row's median marked. */
export function ParticipationStrips({ rows, caption }: { rows: Row[]; caption: string }) {
  const share = (m: Participation) => (m.possible ? (m.voted / m.possible) * 100 : 0);
  return (
    <figure>
      <div className="grid grid-cols-[9rem_minmax(0,1fr)_3.5rem] items-center gap-x-3 gap-y-1">
        <span />
        <div className="relative h-5 text-xs text-ink-2" aria-hidden>
          {[0, 25, 50, 75, 100].map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: `${t}%` }}>
              {t}%
            </span>
          ))}
        </div>
        <span className="text-right text-xs text-ink-2">Median</span>
        {rows.map((r) => {
          const shares = r.members.filter((m) => m.possible > 0).map(share);
          const mid = shares.length ? median(shares) : null;
          return [
            <span key={`${r.key}-l`} className="inline-flex items-center gap-1.5 text-sm">
              <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden />
              <span className="truncate">{r.label}</span>
              <span className="text-xs text-ink-2 tabular">{r.members.length}</span>
            </span>,
            <div key={`${r.key}-s`} className="relative h-8 border-b border-grid">
              {[25, 50, 75].map((t) => (
                <span key={t} className="absolute inset-y-0 border-l border-grid" style={{ left: `${t}%` }} aria-hidden />
              ))}
              {r.members.map((m) => (
                <span
                  key={m.id}
                  tabIndex={0}
                  className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-80 ring-2 ring-surface outline-none hover:opacity-100 focus-visible:ring-accent"
                  style={{ left: `${share(m)}%`, background: r.color }}
                  data-tip={`${m.first_name} ${m.last_name}\nVoted in ${m.voted} of ${plural(m.possible, "division")} (${Math.round(share(m))}%)`}
                >
                  <span className="sr-only">
                    {`${m.first_name} ${m.last_name}`}: {Math.round(share(m))}%
                  </span>
                </span>
              ))}
              {mid !== null && <span className="absolute inset-y-0 border-l-2 border-ink" style={{ left: `${mid}%` }} aria-hidden />}
            </div>,
            <span key={`${r.key}-m`} className="text-right text-sm font-semibold tabular">
              {mid === null ? "—" : pct(mid)}
            </span>,
          ];
        })}
      </div>
      <DataTable summary="Show as a table">
        <table className="w-full max-w-xl text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line text-left text-ink-2">
              <th className="py-1 font-semibold">Member</th>
              <th className="py-1 font-semibold">Party</th>
              <th className="py-1 text-right font-semibold">Voted in</th>
              <th className="py-1 text-right font-semibold">Share</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {rows
              .flatMap((r) => r.members)
              .sort((a, b) => share(b) - share(a))
              .map((m) => (
                <tr key={m.id} className="border-b border-line">
                  <td className="py-1">
                    {`${m.first_name} ${m.last_name}`}
                  </td>
                  <td className="py-1">{party(m.party).short}</td>
                  <td className="py-1 text-right">
                    {m.voted} of {m.possible}
                  </td>
                  <td className="py-1 text-right">{pct(share(m))}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </DataTable>
    </figure>
  );
}
