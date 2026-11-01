import { ReportCorrection } from "@/components/ui";
import { clip, pageMeta } from "@/lib/seo";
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
} from "@/lib/queries";
import { formatDate, money, pct } from "@/lib/format";
import { donorTotals, giftsByMonth, resolveRecipient, returnState, type Recipient } from "@/lib/donations";
import { Card, SegmentedLinks, StatStrip } from "@/components/ui";
import { DataTable, StackedBar } from "@/components/viz";
import { DonorRows } from "@/components/DonorRows";

export const dynamic = "force-dynamic";

const TOP = 15;

type Search = { recipient?: string; return?: string; fy?: string; view?: string };

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const person = getPerson(Number((await params).id));
  if (!person) return {};
  const name = `${person.first_name} ${person.last_name}`;
  const role = person.house === "senate" ? `Senator for ${person.electorate}` : `Member for ${person.electorate}`;
  return pageMeta({
    title: `${name} political donations`,
    description: clip(`Donations and returns for ${name}, ${role}: their campaign return, annual returns and party branch, kept separate. Source: the AEC.`),
    path: `/members/${person.id}/donations`,
  });
}

export default async function DonationsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const { id } = await params;
  const sp = await searchParams;
  const person = getPerson(Number(id));
  if (!person) notFound();

  const base = `/members/${person.id}/donations`;
  const name = `${person.first_name} ${person.last_name}`;
  const returns = getCandidateReturns(person.id);
  const mpReturns = getMpReturns(person.id);
  const branch = getPartyBranch(person.id);
  const { recipient, fellBack } = resolveRecipient(sp.recipient, { member: mpReturns.length > 0, party: !!branch });

  const options: { key: Recipient; label: string; href: string }[] = [
    { key: "candidate", label: "Candidate election return", href: base },
    ...(mpReturns.length ? [{ key: "member" as const, label: "Member's annual returns", href: `${base}?recipient=member` }] : []),
    ...(branch ? [{ key: "party" as const, label: "Related party return", href: `${base}?recipient=party` }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-semibold">Recipient</p>
        <SegmentedLinks active={recipient} options={options} />
        <p className="text-sm text-ink-2">
          Each recipient lodges its own return with the AEC. Figures are never added across recipients.
        </p>
        {fellBack && <p className="text-sm">That recipient isn&apos;t available for {name}, so their candidate return is shown.</p>}
      </div>

      {recipient === "candidate" && <CandidateView base={base} name={name} returns={returns} selectedId={sp.return} view={sp.view} />}
      {recipient === "member" && <MemberView name={name} mpReturns={mpReturns} />}
      {recipient === "party" && branch && <PartyView base={base} name={name} branch={branch} fy={sp.fy} />}

      <details className="card p-5 text-sm">
        <summary className="cursor-pointer font-semibold">About these figures</summary>
        <div className="mt-3 space-y-2 text-ink-2">
          <p>
            Source: the <a className="link" href="https://transparency.aec.gov.au/">AEC Transparency Register</a>.
            Candidates lodge an election return after each election they contest. Sitting members lodge annual returns
            for donations received between elections (published each February), and parties lodge their own annual
            returns.
          </p>
          <p>
            A donor has to be named once their gifts total more than the disclosure threshold. The rest appear only in the total, shown
            here as &ldquo;donors not named&rdquo;. A nil return means the candidate declared no gifts. &ldquo;No return
            found&rdquo; means none was matched in the data loaded here (candidate returns from 2022 onwards), which
            isn&apos;t the same as $0.
          </p>
          <p>Disclosed amounts may not represent all money received. A donation doesn&apos;t show that a donor influenced a vote or decision.</p>
        </div>
      </details>
      <ReportCorrection record={`Donations: ${person.first_name} ${person.last_name}`} path={`/members/${person.id}/donations`} />
    </div>
  );
}

// ---------- Candidate election return ----------

function CandidateView({ base, name, returns, selectedId, view }: { base: string; name: string; returns: DonationReturn[]; selectedId?: string; view?: string }) {
  const selected = returns.find((r) => String(r.id) === selectedId) ?? returns[0];
  const gifts = selected ? getReturnGifts(selected.id) : [];
  const state = returnState(selected, gifts);

  if (state.kind === "missing") {
    return (
      <Card title={`Candidate election return · ${name}`}>
        <p>No candidate election return was found for {name} in the data loaded here (federal elections and by-elections since 2022).</p>
        <p className="mt-2 text-sm text-ink-2">
          This doesn&apos;t mean they received nothing. Senators, for example, usually report through their party&apos;s Senate
          group return, which isn&apos;t matched to individual senators here.
        </p>
      </Card>
    );
  }
  const ret = selected!;
  const donors = donorTotals(gifts);
  const top = donors[0];
  const period = `${ret.event}${ret.electorate ? ` · ${ret.electorate}` : ""}`;
  const timeView = view === "time";
  const href = (q: Record<string, string>) => `${base}?${new URLSearchParams({ return: String(ret.id), ...q })}`;

  return (
    <section aria-labelledby="return-heading" className="space-y-6">
      <div>
        <p className="kicker">Candidate election return</p>
        <h2 id="return-heading" className="serif mt-1 text-3xl font-semibold">
          {name}&apos;s campaign · {ret.event}
        </h2>
        {returns.length > 1 && (
          <div className="mt-3">
            <SegmentedLinks
              active={String(ret.id)}
              options={returns.map((r) => ({ key: String(r.id), label: r.event.replace(/ Federal Election/i, ""), href: `${base}?return=${r.id}` }))}
            />
          </div>
        )}
      </div>

      {state.kind === "nil" || state.kind === "zero" ? (
        <Card>
          <p className="text-lg">
            {state.kind === "nil" ? (
              <>
                <strong>Nil return.</strong> {name} declared no gifts as a candidate at the {ret.event}.
              </>
            ) : (
              <>
                <strong>$0 in gifts reported</strong> on {name}&apos;s return for the {ret.event}.
              </>
            )}
          </p>
          {ret.party && (
            <p className="mt-2 text-sm text-ink-2">
              Party named on the return: {ret.party}. Parties report their own donations on separate returns.
            </p>
          )}
          {!!ret.total_expenditure && (
            <p className="mt-2 text-sm text-ink-2">Electoral expenditure reported: {money(ret.total_expenditure)}.</p>
          )}
        </Card>
      ) : (
        <>
          <StatStrip
            items={[
              { label: "Gifts reported", value: money(state.total, true), note: `${period} · AUD` },
              { label: "Donors named", value: String(donors.length), note: `of ${state.donorCount.toLocaleString()} donors reported` },
              {
                label: "Largest named donor",
                value: top ? pct((top.value / state.total) * 100) : "—",
                note: top ? `${money(top.value)} of ${money(state.total)}` : "No donors named",
              },
            ]}
          />
          <Card title="Where the reported gifts came from" subtitle={`Recipient: ${name}'s candidate campaign · ${period}`}>
            <div className="mb-6">
              <div className="mb-1.5 flex flex-wrap justify-between gap-x-4 text-sm tabular">
                <span>Named donors {money(state.named)} ({pct((state.named / state.total) * 100)})</span>
                <span>Not named {money(state.unnamed)} ({pct((state.unnamed / state.total) * 100)})</span>
              </div>
              <StackedBar
                height={10}
                segments={[
                  { key: "named", value: state.named, color: "var(--bar)", tip: `Named donors: ${money(state.named)}` },
                  { key: "unnamed", value: state.unnamed, color: "var(--offline)", tip: `Donors not named: ${money(state.unnamed)}` },
                ]}
              />
              <p className="mt-2 text-sm text-ink-2">Donors who gave less than the disclosure threshold aren&apos;t named.</p>
              {state.inconsistent && (
                <p className="mt-2 text-sm font-semibold">
                  The gifts itemised on this return ({money(state.named)}) add up to more than the total it reports ({money(state.total)}).
                  Both figures are shown as published by the AEC.
                </p>
              )}
            </div>

            <SegmentedLinks
              active={timeView ? "time" : "donor"}
              options={[
                { key: "donor", label: "By donor", href: href({}) },
                { key: "time", label: "By month", href: href({ view: "time" }) },
              ]}
            />
            <div className="mt-5">
              {timeView ? (
                <DonorRows
                  total={state.named}
                  shareLabel="of named gifts"
                  rows={giftsByMonth(gifts).map((m) => ({
                    key: m.month,
                    name: new Date(m.month + "-01T00:00:00").toLocaleDateString("en-AU", { month: "long", year: "numeric" }),
                    value: m.value,
                    note: `${m.gifts} named ${m.gifts === 1 ? "gift" : "gifts"}`,
                  }))}
                />
              ) : (
                <>
                  <DonorRows
                    total={state.total}
                    rows={[
                      ...donors.slice(0, TOP).map((d) => ({
                        key: d.donor,
                        name: d.donor,
                        value: d.value,
                        note: d.gifts > 1 ? `${d.gifts} gifts` : d.first ? formatDate(d.first) : undefined,
                      })),
                      ...(state.unnamed > 0 ? [{ key: "unnamed", name: "Donors not named (below threshold)", value: state.unnamed, muted: true }] : []),
                    ]}
                  />
                  {donors.length > TOP && (
                    <DataTable summary={`All ${donors.length} named donors`}>
                      <AllDonors rows={donors} />
                    </DataTable>
                  )}
                </>
              )}
            </div>
          </Card>
        </>
      )}
    </section>
  );
}

// ---------- Member's annual returns ----------

function MemberView({ name, mpReturns }: { name: string; mpReturns: ReturnType<typeof getMpReturns> }) {
  return (
    <section aria-labelledby="member-heading" className="space-y-6">
      <div>
        <p className="kicker">Member&apos;s annual returns</p>
        <h2 id="member-heading" className="serif mt-1 text-3xl font-semibold">
          Donations to {name} as a sitting member
        </h2>
      </div>
      {mpReturns.map((r) => {
        const named = r.receipts.reduce((s, x) => s + x.value, 0);
        const donors = donorTotals(r.receipts.map((x) => ({ donor: x.donor, date: null, value: x.value })));
        return (
          <Card
            key={r.financial_year}
            title={`${r.financial_year} financial year`}
            subtitle={`${money(r.total)} from ${r.donor_count} ${r.donor_count === 1 ? "donor" : "donors"} · AUD`}
          >
            {donors.length ? (
              <DonorRows
                total={r.total}
                rows={[
                  ...donors.map((d) => ({ key: d.donor, name: d.donor, value: d.value })),
                  ...(r.total > named ? [{ key: "unnamed", name: "Donors not named (below threshold)", value: r.total - named, muted: true }] : []),
                ]}
              />
            ) : (
              <p className="text-sm text-ink-2">No donors are named on this return; all gifts were below the disclosure threshold.</p>
            )}
          </Card>
        );
      })}
    </section>
  );
}

// ---------- Related party return ----------

function PartyView({ base, name, branch, fy: requestedFy }: { base: string; name: string; branch: { branch: string; basis: string }; fy?: string }) {
  const years = partyFinancialYears(branch.branch);
  const fy = years.includes(requestedFy ?? "") ? requestedFy! : years[0];
  if (!fy) {
    return <Card title={branch.branch}>No annual returns for this party branch are in the data loaded here.</Card>;
  }
  const { donors, byType } = getPartyReceipts(branch.branch, fy);
  const donated = donors.reduce((s, d) => s + d.value, 0);
  const other = byType.filter((t) => t.receipt_type !== "Donation Received");
  const top = donors[0];

  return (
    <section aria-labelledby="party-heading" className="space-y-6">
      <div>
        <p className="kicker">Related party return</p>
        <h2 id="party-heading" className="serif mt-1 text-3xl font-semibold">
          {branch.branch} · {fy}
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          {branch.basis === "own-return"
            ? `The party named on ${name}'s candidate return.`
            : `Matched by ${name}'s party and state; not named on a return of theirs.`}{" "}
          This is the party&apos;s own return, not money given to {name}.
        </p>
        {years.length > 1 && (
          <div className="mt-3">
            <SegmentedLinks active={fy} options={years.map((y) => ({ key: y, label: y, href: `${base}?recipient=party&fy=${y}` }))} />
          </div>
        )}
      </div>

      <StatStrip
        items={[
          { label: "Donations received", value: money(donated, true), note: `${fy} annual return · AUD` },
          { label: "Donors named", value: donors.length.toLocaleString(), note: "Gave more than the disclosure threshold" },
          {
            label: "Largest donor",
            value: top && donated ? pct((top.value / donated) * 100) : "—",
            note: top ? `${top.donor}: ${money(top.value)}` : undefined,
          },
        ]}
      />

      <Card title="Who donated to the party" subtitle={`Receipts the party's return classifies as donations · ${fy}`}>
        <DonorRows
          total={donated}
          shareLabel="of donations"
          rows={donors.slice(0, TOP).map((d) => ({ key: d.donor, name: d.donor, value: d.value, note: d.gifts > 1 ? `${d.gifts} gifts` : undefined }))}
        />
        {donors.length > TOP && (
          <DataTable summary={`All ${donors.length} donors`}>
            <AllDonors rows={donors} />
          </DataTable>
        )}
        {other.length > 0 && (
          <div className="mt-6 border-t border-line pt-4 text-sm">
            <h3 className="font-semibold">Other money received, not counted as donations</h3>
            <dl className="mt-2 grid grid-cols-[auto_auto] justify-start gap-x-6 gap-y-1">
              {other.map((t) => (
                <div key={t.receipt_type} className="contents">
                  <dt className="text-ink-2">{t.receipt_type}</dt>
                  <dd className="text-right tabular">{money(t.value)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-ink-2">As classified on the party&apos;s return. These can include public funding, loans and transfers between branches.</p>
          </div>
        )}
      </Card>
    </section>
  );
}

function AllDonors({ rows }: { rows: { donor: string; value: number; gifts: number }[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-ink-2">
        <tr className="border-b border-line">
          <th className="py-1.5 pr-4 font-normal">Donor</th>
          <th className="py-1.5 pr-4 text-right font-normal">Gifts</th>
          <th className="py-1.5 text-right font-normal">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((d) => (
          <tr key={d.donor} className="border-b border-line">
            <td className="py-1.5 pr-4">{d.donor}</td>
            <td className="py-1.5 pr-4 text-right">{d.gifts}</td>
            <td className="py-1.5 text-right">{money(d.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
