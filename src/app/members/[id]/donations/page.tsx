import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getCandidateReturns,
  getMpReturns,
  getPartyBranch,
  getPartyReceipts,
  getPerson,
  getReturnGifts,
  partyFinancialYears,
  type DonationReturn,
  type Gift,
} from "@/lib/queries";
import { formatDate, money, pct } from "@/lib/format";
import { BarList, Callout, Card, Chip, RowList, SegmentedLinks, StatStrip, WithAside, type BarItem } from "@/components/ui";
import { DataTable, StackedBar } from "@/components/viz";

export const dynamic = "force-dynamic";

const TOP = 15;

type Search = { recipient?: string; return?: string; fy?: string; view?: string };

export default async function DonationsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const { id } = await params;
  const sp = await searchParams;
  const person = getPerson(Number(id));
  if (!person) notFound();

  const base = `/members/${person.id}/donations`;
  const returns = getCandidateReturns(person.id);
  const mpReturns = getMpReturns(person.id);
  const branch = getPartyBranch(person.id);
  const years = branch ? partyFinancialYears(branch) : [];
  const recipient = sp.recipient === "party" && branch ? "party" : sp.recipient === "mp" && mpReturns.length ? "mp" : "candidate";
  const selected = returns.find((r) => String(r.id) === sp.return) ?? returns[0];
  const view = sp.view === "time" ? "time" : "donor";
  const fy = years.includes(sp.fy ?? "") ? sp.fy! : years[0];
  const name = `${person.first_name} ${person.last_name}`;

  const aside = (
    <Recipients base={base} active={recipient} name={name} selected={selected} branch={branch} hasMp={mpReturns.length > 0} />
  );

  return (
    <div className="space-y-6">
      {recipient === "candidate" && (
        <CandidateView base={base} returns={returns} selected={selected} view={view} name={name} branch={branch} aside={aside} />
      )}
      {recipient === "party" && branch && <PartyView base={base} branch={branch} years={years} fy={fy} aside={aside} />}
      {recipient === "mp" && <MpView mpReturns={mpReturns} name={name} aside={aside} />}
    </div>
  );
}

/** Side panel naming every recipient, so it's always clear whose money is being shown. */
function Recipients({
  base,
  active,
  name,
  selected,
  branch,
  hasMp,
}: {
  base: string;
  active: string;
  name: string;
  selected?: DonationReturn;
  branch: string | null;
  hasMp: boolean;
}) {
  const rows = [
    {
      key: "candidate",
      chip: "Candidate return",
      title: `${name}'s campaign`,
      href: base,
      available: !!selected,
      detail: selected ? `${selected.event}${selected.nil_return ? " · nil return" : ""}` : "No candidate return found",
    },
    ...(hasMp
      ? [{ key: "mp", chip: "Annual return", title: `${name} as a sitting member`, href: `${base}?recipient=mp`, available: true, detail: "Donations received between elections" }]
      : []),
    ...(branch
      ? [{ key: "party", chip: "Party return", title: branch, href: `${base}?recipient=party`, available: true, detail: "Separate recipient · funds the party's campaigns" }]
      : []),
  ];
  return (
    <>
      <Card title={<span className="text-lg">Keep the recipient visible</span>}>
        <RowList>
          {rows.map((r) => (
            <li key={r.key} className="py-4 first:pt-0">
              <Chip tone={r.key === active ? "accent" : "neutral"}>{r.chip}</Chip>
              {r.key === active || !r.available ? (
                <p className="mt-2 font-medium">{r.title}</p>
              ) : (
                <Link href={r.href} className="mt-2 block font-medium text-accent hover:underline">
                  {r.title}
                </Link>
              )}
              <p className="text-sm text-ink-2">
                {r.key === active ? "Shown here" : "Not included in these totals"} · {r.detail}
              </p>
            </li>
          ))}
        </RowList>
        <div className="mt-4">
          <Callout>
            Disclosed amounts may not represent all funds received. Only gifts above the disclosure threshold have to be
            named. A donation doesn&apos;t mean a donor influenced a vote or decision.
          </Callout>
        </div>
      </Card>
      <p className="text-xs text-muted">
        Source:{" "}
        <a className="link" href="https://transparency.aec.gov.au/">AEC Transparency Register</a>. Returns are lodged
        by candidates and parties; election returns are published about 24 weeks after polling day and annual returns
        each February.
      </p>
    </>
  );
}

// ---------- Candidate return ----------

function CandidateView({
  base,
  returns,
  selected,
  view,
  name,
  branch,
  aside,
}: {
  base: string;
  returns: DonationReturn[];
  selected?: DonationReturn;
  view: string;
  name: string;
  branch: string | null;
  aside: React.ReactNode;
}) {
  if (!selected) {
    return (
      <WithAside
        main={
          <Card title="No candidate return">
            <p className="text-sm">
              No candidate election return was found for {name}. Senate campaigns are usually reported on their party&apos;s
              Senate group return rather than by each senator.
            </p>
            {branch && (
              <Link href={`${base}?recipient=party`} className="mt-4 inline-block rounded-md border border-line px-3 py-1.5 text-sm hover:border-accent">
                See donations to {branch} →
              </Link>
            )}
          </Card>
        }
        aside={aside}
      />
    );
  }

  const gifts = getReturnGifts(selected.id);
  const donors = aggregate(gifts);
  const itemised = gifts.reduce((s, g) => s + g.value, 0);
  const unitemised = Math.max(selected.total_gifts - itemised, 0);
  const top = donors[0];
  // A return can report no gifts without being marked nil; treat both the same.
  const noGifts = !!selected.nil_return || selected.total_gifts === 0;
  const href = (q: Record<string, string>) => `${base}?${new URLSearchParams({ return: String(selected.id), ...q })}`;

  return (
    <>
      <StatStrip
        items={
          noGifts
            ? [
                { label: "Disclosed candidate donations", value: "$0", note: `${selected.nil_return ? "Nil return" : "No gifts reported"} · ${selected.event}` },
                { label: "Donors reported", value: "0", note: "On their own candidate return" },
                {
                  label: "Where campaign money goes",
                  value: branch ? "Party" : "—",
                  note: branch ? `Donations go to ${branch}` : "No party branch recorded",
                },
              ]
            : [
                { label: "Disclosed candidate donations", value: money(selected.total_gifts, true), note: `${selected.event} return · AUD` },
                {
                  label: "Identified donors",
                  value: String(donors.length),
                  note: `Named, of ${selected.donor_count.toLocaleString()} donors reported in total`,
                },
                {
                  label: "Largest donor share",
                  value: top && selected.total_gifts ? pct((top.value / selected.total_gifts) * 100) : "—",
                  note: top ? `${money(top.value)} of ${money(selected.total_gifts)} disclosed` : "No donors named",
                },
              ]
        }
      />

      <WithAside
        main={
          <Card
            title="Where disclosed donations came from"
            subtitle={`Recipient: ${name}'s candidate campaign · ${selected.event} · AUD`}
          >
            {returns.length > 1 && (
              <div className="mb-4 flex flex-wrap gap-2 text-sm">
                <span className="self-center text-ink-2">Election:</span>
                <SegmentedLinks
                  active={String(selected.id)}
                  options={returns.map((r) => ({ key: String(r.id), label: r.event.replace(/ Federal Election/i, ""), href: `${base}?return=${r.id}` }))}
                />
              </div>
            )}

            {noGifts ? (
              <div className="space-y-4 text-sm">
                <p>
                  {selected.nil_return ? (
                    <>
                      {name} lodged a <strong>nil return</strong> for the {selected.event}
                    </>
                  ) : (
                    <>
                      {name}&apos;s return for the {selected.event} reports <strong>no gifts</strong>
                    </>
                  )}
                  : no donations were received personally as a candidate.
                </p>
                {!!selected.total_expenditure && (
                  <p>
                    Reported electoral expenditure: <strong>{money(selected.total_expenditure)}</strong>.
                  </p>
                )}
                <p className="text-ink-2">
                  This is normal for major-party candidates. Their campaigns are mostly funded by the party, which reports
                  its own donations separately.
                </p>
                {branch && (
                  <Link href={`${base}?recipient=party`} className="inline-block rounded-md border border-line px-3 py-1.5 hover:border-accent">
                    See donations to {branch} →
                  </Link>
                )}
              </div>
            ) : (
              <>
                <SegmentedLinks
                  active={view}
                  options={[
                    { key: "donor", label: "By donor", href: href({}) },
                    { key: "time", label: "Over time", href: href({ view: "time" }) },
                  ]}
                />
                <div className="mt-6">
                  <div className="mb-2 flex flex-wrap justify-between gap-x-4 text-sm">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block size-3 rounded-sm" style={{ background: "var(--bar)" }} aria-hidden />
                      Named donors <strong className="tabular">{money(itemised)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block size-3 rounded-sm" style={{ background: "var(--offline)" }} aria-hidden />
                      Not named <strong className="tabular">{money(unitemised)}</strong>
                    </span>
                  </div>
                  <StackedBar
                    height={12}
                    segments={[
                      { key: "named", value: itemised, color: "var(--bar)", tip: `Named donors: ${money(itemised)} (${pct((itemised / selected.total_gifts) * 100)})` },
                      { key: "unnamed", value: unitemised, color: "var(--offline)", tip: `Not named: ${money(unitemised)} (${pct((unitemised / selected.total_gifts) * 100)})\nGifts below the disclosure threshold` },
                    ]}
                  />
                  <p className="mt-2 mb-8 text-sm text-ink-2">
                    {unitemised > 0
                      ? `${pct((unitemised / selected.total_gifts) * 100)} of the money came from donors who gave less than the disclosure threshold, so they aren't named.`
                      : "Every donor on this return is named."}
                  </p>
                  {view === "donor" ? (
                    <>
                      <BarList
                        max={Math.max(top?.value ?? 0, unitemised)}
                        items={[
                          ...donors.slice(0, TOP).map(
                            (d): BarItem => ({
                              key: d.donor,
                              label: d.donor,
                              value: d.value,
                              display: money(d.value),
                              sub: d.gifts > 1 ? `${d.gifts} gifts` : d.first ? formatDate(d.first) : undefined,
                              subRight: pct((d.value / selected.total_gifts) * 100, 1) + " of total",
                            }),
                          ),
                          ...(unitemised > 0
                            ? [
                                {
                                  key: "unitemised",
                                  label: <span className="text-ink-2">Donors not named</span>,
                                  value: unitemised,
                                  display: money(unitemised),
                                  color: "var(--offline)",
                                  sub: "Gifts below the disclosure threshold don't have to be itemised",
                                  subRight: pct((unitemised / selected.total_gifts) * 100, 1) + " of total",
                                } satisfies BarItem,
                              ]
                            : []),
                        ]}
                      />
                      {donors.length > TOP && (
                        <DataTable summary={`All ${donors.length} named donors`}>
                          <DonorTable rows={donors} />
                        </DataTable>
                      )}
                    </>
                  ) : (
                    <BarList
                      items={byMonth(gifts).map((m) => ({
                        key: m.month,
                        label: new Date(m.month + "-01T00:00:00").toLocaleDateString("en-AU", { month: "long", year: "numeric" }),
                        value: m.value,
                        display: money(m.value),
                        sub: `${m.gifts} named ${m.gifts === 1 ? "gift" : "gifts"}`,
                      }))}
                    />
                  )}
                </div>
                {selected.total_expenditure !== null && selected.total_expenditure > 0 && (
                  <p className="mt-6 text-sm text-ink-2">
                    Reported electoral expenditure for this campaign: <strong className="text-ink">{money(selected.total_expenditure)}</strong>.
                  </p>
                )}
              </>
            )}
          </Card>
        }
        aside={aside}
      />
    </>
  );
}

// ---------- Party branch ----------

function PartyView({ base, branch, years, fy, aside }: { base: string; branch: string; years: string[]; fy: string; aside: React.ReactNode }) {
  const { donors, byType } = getPartyReceipts(branch, fy);
  const donated = donors.reduce((s, d) => s + d.value, 0);
  const other = byType.filter((t) => t.receipt_type !== "Donation Received");
  const top = donors[0];

  return (
    <>
      <StatStrip
        items={[
          { label: `Donations to ${branch}`, value: money(donated, true), note: `${fy} annual return · AUD` },
          { label: "Named donors", value: donors.length.toLocaleString(), note: "Above the disclosure threshold" },
          {
            label: "Largest donor share",
            value: top && donated ? pct((top.value / donated) * 100) : "—",
            note: top ? `${top.donor}: ${money(top.value)}` : undefined,
          },
        ]}
      />
      <WithAside
        main={
          <Card title="Who donated to the party" subtitle={`Recipient: ${branch} · separate from any candidate's own return · AUD`}>
            {years.length > 1 && (
              <SegmentedLinks
                active={fy}
                options={years.map((y) => ({ key: y, label: y, href: `${base}?recipient=party&fy=${y}` }))}
              />
            )}
            <div className="mt-6">
              <BarList
                items={donors.slice(0, TOP).map((d) => ({
                  key: d.donor,
                  label: d.donor,
                  value: d.value,
                  display: money(d.value),
                  sub: d.gifts > 1 ? `${d.gifts} gifts` : undefined,
                  subRight: pct((d.value / donated) * 100, 1) + " of donations",
                }))}
              />
              {donors.length > TOP && (
                <DataTable summary={`All ${donors.length} named donors`}>
                  <DonorTable rows={donors} />
                </DataTable>
              )}
            </div>
            {other.length > 0 && (
              <div className="mt-6 text-sm text-ink-2">
                <p className="font-medium text-ink">Other money received (not donations)</p>
                <ul className="mt-1 space-y-0.5">
                  {other.map((t) => (
                    <li key={t.receipt_type}>
                      {t.receipt_type}: <span className="tabular">{money(t.value)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1">Includes public election funding, loans, fundraising and transfers between party branches.</p>
              </div>
            )}
          </Card>
        }
        aside={aside}
      />
    </>
  );
}

// ---------- MP annual returns ----------

function MpView({ mpReturns, name, aside }: { mpReturns: ReturnType<typeof getMpReturns>; name: string; aside: React.ReactNode }) {
  const latest = mpReturns[0];
  return (
    <>
      <StatStrip
        items={[
          { label: "Donations as a sitting member", value: money(latest.total), note: `${latest.financial_year} annual return` },
          { label: "Donors", value: String(latest.donor_count), note: "Reported on that return" },
          { label: "Annual returns lodged", value: String(mpReturns.length), note: mpReturns.map((r) => r.financial_year).join(", ") },
        ]}
      />
      <WithAside
        aside={aside}
        main={
          <Card title={`Donations to ${name} between elections`} subtitle="Recipient: the member personally, reported on annual returns · AUD">
            <div className="space-y-6">
              {mpReturns.map((r) => (
                <div key={r.financial_year}>
                  <h3 className="mb-3 text-sm font-semibold">
                    {r.financial_year} · {money(r.total)} from {r.donor_count} {r.donor_count === 1 ? "donor" : "donors"}
                  </h3>
                  {r.total > r.receipts.reduce((s, x) => s + x.value, 0) && (
                <p className="mb-3 text-sm text-ink-2">
                  {money(r.total - r.receipts.reduce((s, x) => s + x.value, 0))} came from donors below the disclosure
                  threshold, who aren&apos;t named.
                </p>
              )}
              {r.receipts.length ? (
                    <BarList
                      items={aggregate(r.receipts.map((x) => ({ donor: x.donor, date: null, value: x.value }))).map((d) => ({
                        key: d.donor,
                        label: d.donor,
                        value: d.value,
                        display: money(d.value),
                      }))}
                    />
                  ) : (
                    <p className="text-sm text-ink-2">No donors named.</p>
                  )}
                </div>
              ))}
            </div>
          </Card>
        }
      />
    </>
  );
}

// ---------- helpers ----------

function aggregate(gifts: Gift[]) {
  const by = new Map<string, { donor: string; value: number; gifts: number; first: string | null }>();
  for (const g of gifts) {
    const key = g.donor.toLowerCase().replace(/\s+/g, " ");
    const row = by.get(key) ?? { donor: g.donor, value: 0, gifts: 0, first: g.date };
    row.value += g.value;
    row.gifts++;
    if (g.date && (!row.first || g.date < row.first)) row.first = g.date;
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) => b.value - a.value);
}

function byMonth(gifts: Gift[]) {
  const by = new Map<string, { month: string; value: number; gifts: number }>();
  for (const g of gifts) {
    if (!g.date) continue;
    const month = g.date.slice(0, 7);
    const row = by.get(month) ?? { month, value: 0, gifts: 0 };
    row.value += g.value;
    row.gifts++;
    by.set(month, row);
  }
  return [...by.values()].sort((a, b) => a.month.localeCompare(b.month));
}

function DonorTable({ rows }: { rows: { donor: string; value: number; gifts: number }[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-muted">
        <tr className="border-b border-line">
          <th className="py-1 pr-4 font-normal">Donor</th>
          <th className="py-1 pr-4 text-right font-normal">Gifts</th>
          <th className="py-1 text-right font-normal">Total</th>
        </tr>
      </thead>
      <tbody className="tabular">
        {rows.map((d) => (
          <tr key={d.donor} className="border-b border-line">
            <td className="py-1 pr-4">{d.donor}</td>
            <td className="py-1 pr-4 text-right">{d.gifts}</td>
            <td className="py-1 text-right">{money(d.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
