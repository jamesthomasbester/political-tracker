import { notFound } from "next/navigation";
import { clip, pageMeta } from "@/lib/seo";
import { getPerson } from "@/lib/queries";
import { chamberMedian, getMemberExpenses } from "@/lib/expense-queries";
import { CATEGORY_NOTES, byCategory, byQuarter, periodLabel, periodOptions, spanLabel } from "@/lib/expenses";
import { money } from "@/lib/format";
import { Callout, Card, ReportCorrection, SegmentedLinks, StatStrip } from "@/components/ui";
import { DataTable } from "@/components/viz";
import { DonorRows } from "@/components/DonorRows";

export const dynamic = "force-dynamic";

const IPEA = "https://www.ipea.gov.au/reporting/expenditure";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const person = getPerson(Number((await params).id));
  if (!person) return {};
  const name = `${person.first_name} ${person.last_name}`;
  const role = person.house === "senate" ? `Senator for ${person.electorate}` : `Member for ${person.electorate}`;
  return pageMeta({
    title: `${name} parliamentary expenses`,
    description: clip(`Work expenses claimed by ${name}, ${role}: travel, office and car costs by quarter and category. Source: the Independent Parliamentary Expenses Authority.`),
    path: `/members/${person.id}/expenses`,
  });
}

export default async function ExpensesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ period?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const person = getPerson(Number(id));
  if (!person) notFound();

  const name = `${person.first_name} ${person.last_name}`;
  const base = `/members/${person.id}/expenses`;
  const data = getMemberExpenses(person.id);
  const correction = <ReportCorrection record={`Expenses: ${name}`} path={base} />;

  if (!data) {
    return <Card>Expense records haven&apos;t been loaded yet. They&apos;ll appear after the next data update.</Card>;
  }
  const own = [...new Set(data.rows.map((r) => r.period))];
  if (!own.length) {
    return (
      <div className="space-y-6">
        <Card>
          No expenses are recorded for {name} as a parliamentarian in the quarters loaded here ({spanLabel(data.periods.map((p) => p.period))}).
        </Card>
        <OtherRoles name={name} roles={data.otherRoles} />
        <About name={name} search={data.ipeaSearch ?? name} latest={data.periods.at(-1)} />
        {correction}
      </div>
    );
  }

  // Periods run from the member's first quarter with claims to their last, so new and former members don't get empty years.
  own.sort();
  const [firstOwn, lastOwn] = [own[0], own.at(-1)!];
  const available = data.periods.map((p) => p.period).filter((p) => p >= firstOwn && p <= lastOwn);
  const stopped = lastOwn < data.periods.at(-1)!.period;
  const options = periodOptions(available).map((o) => (o.key === "recent" && stopped ? { ...o, label: "Last 4 quarters on record" } : o));
  const option = options.find((o) => o.key === sp.period) ?? options[0];
  const inPeriod = data.rows.filter((r) => option.periods.includes(r.period));
  const categories = byCategory(inPeriod);
  const total = categories.reduce((s, c) => s + c.amount, 0);
  const repaid = data.repayments.filter((r) => option.periods.includes(r.period)).reduce((s, r) => s + r.amount, 0);
  const chamber = person.house === "senate" ? "senators" : "members of the House";
  const mid = person.votes_possible !== null ? chamberMedian(person.house, option.periods) : null;
  const quarters = byQuarter(data.rows, available);

  return (
    <div className="space-y-8">
      <section aria-labelledby="expenses-heading" className="space-y-4">
        <div>
          <p className="kicker">Parliamentary work expenses</p>
          <h2 id="expenses-heading" className="serif mt-1 text-3xl font-semibold">
            What {name}&apos;s office claimed · {spanLabel(option.periods)}
          </h2>
          <p className="mt-1 max-w-3xl text-ink-2">
            Travel, office and car costs paid under the parliamentary expenses rules, as reported by the Independent Parliamentary Expenses
            Authority. Staff salaries aren&apos;t included.
          </p>
        </div>
        <SegmentedLinks
          active={option.key}
          options={options.map((o) => ({ key: o.key, label: o.label, href: o.key === "recent" ? base : `${base}?period=${encodeURIComponent(o.key)}` }))}
        />
      </section>

      <StatStrip
        items={[
          { label: "Claimed", value: money(total), note: `${option.periods.length} ${option.periods.length === 1 ? "quarter" : "quarters"} · AUD` },
          mid && mid.median !== null
            ? { label: `Median for current ${chamber}`, value: money(mid.median), note: `${mid.members} with claims in every quarter of this period` }
            : { label: `Median for current ${chamber}`, value: "—", note: "Shown for current members only" },
          { label: "Repaid", value: money(repaid), note: repaid ? "Repayments reported in these quarters" : "No repayments reported in these quarters" },
        ]}
      />

      <Card title="By category" subtitle={`IPEA's categories · ${spanLabel(option.periods)}`}>
        <DonorRows
          label="Category"
          shareLabel="of claims in this period"
          total={total}
          rows={categories.map((c) => ({ key: c.category, name: c.category, value: c.amount, note: CATEGORY_NOTES[c.category] }))}
        />
        <DataTable summary="Every subcategory">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="py-1.5 pr-4 font-normal">Category</th>
                <th className="py-1.5 pr-4 font-normal">Subcategory</th>
                <th className="py-1.5 pr-4 text-right font-normal">Line items</th>
                <th className="py-1.5 text-right font-normal">Amount</th>
              </tr>
            </thead>
            <tbody>
              {categories.flatMap((c) =>
                c.subcategories.map((s) => (
                  <tr key={`${c.category}|${s.subcategory}`} className="border-b border-line">
                    <td className="py-1.5 pr-4">{c.category}</td>
                    <td className="py-1.5 pr-4">{s.subcategory}</td>
                    <td className="py-1.5 pr-4 text-right tabular">{s.items.toLocaleString()}</td>
                    <td className="py-1.5 text-right tabular">{money(s.amount)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </DataTable>
      </Card>

      {(categories.some((c) => c.amount < 0) || quarters.some((q) => q.amount < 0)) && (
        <Callout>Some amounts are negative. These are credits, such as refunds or reversed charges, which IPEA reports in the quarter they were processed.</Callout>
      )}

      <Card title="By quarter" subtitle={`Every quarter loaded, ${spanLabel(available)}. The selected period is highlighted.`}>
        <QuarterColumns quarters={quarters} selected={option.periods} />
      </Card>

      <OtherRoles name={name} roles={data.otherRoles} />
      <About name={name} search={data.ipeaSearch ?? name} latest={data.periods.at(-1)} />
      {correction}
    </div>
  );
}

/** One column per quarter, on a shared scale; amounts are in the tooltip and the table below. */
function QuarterColumns({ quarters, selected }: { quarters: { period: string; amount: number }[]; selected: string[] }) {
  const max = Math.max(...quarters.map((q) => q.amount), 1);
  return (
    <div>
      <div className="flex h-40 items-end gap-1 border-b border-axis" aria-hidden>
        {quarters.map((q) => (
          <div
            key={q.period}
            className="min-w-0 flex-1 rounded-t-sm outline-none focus-visible:ring-2 focus-visible:ring-accent"
            style={{
              // A credit (negative quarter) is drawn as a sliver; the table gives the amount.
              height: `${q.amount > 0 ? Math.max((q.amount / max) * 100, 1) : q.amount < 0 ? 1 : 0}%`,
              background: selected.includes(q.period) ? "var(--bar)" : "var(--offline)",
            }}
            data-tip={`${periodLabel(q.period)}: ${money(q.amount)}`}
          />
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-xs text-ink-2" aria-hidden>
        {quarters.map((q) => (
          <span key={q.period} className="min-w-0 flex-1 text-center">
            {q.period.endsWith("Q03") ? q.period.slice(0, 4) : ""}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-2">Year labels mark each July–September quarter, the start of a financial year.</p>
      <DataTable summary="Amounts by quarter">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-ink-2">
            <tr className="border-b border-line">
              <th className="py-1.5 pr-4 font-normal">Quarter</th>
              <th className="py-1.5 text-right font-normal">Claimed</th>
            </tr>
          </thead>
          <tbody>
            {[...quarters].reverse().map((q) => (
              <tr key={q.period} className="border-b border-line">
                <td className="py-1.5 pr-4">{periodLabel(q.period)}</td>
                <td className="py-1.5 text-right tabular">{money(q.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </div>
  );
}

function OtherRoles({ name, roles }: { name: string; roles: { role: string; full_name: string; amount: number; first: string; last: string }[] }) {
  if (!roles.length) return null;
  return (
    <Card title="Records under another role" subtitle={`IPEA reports these separately from ${name}'s claims as a parliamentarian, so they aren't counted above.`}>
      <ul className="divide-y divide-line">
        {roles.map((r) => (
          <li key={r.role} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
            <span>
              <span className="font-medium">{r.role || "Role not recorded"}</span>
              <span className="block text-sm text-ink-2">
                {r.full_name} · {r.first === r.last ? periodLabel(r.first) : `${periodLabel(r.first)} to ${periodLabel(r.last)}`}
              </span>
            </span>
            <span className="font-semibold tabular">{money(r.amount)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function About({ name, search, latest }: { name: string; search: string; latest?: { period: string; dataset_url: string } }) {
  return (
    <details className="card p-5 text-sm">
      <summary className="cursor-pointer font-semibold">About these figures</summary>
      <div className="mt-3 space-y-2 text-ink-2">
        <p>
          Source: the <a className="link" href={IPEA}>Independent Parliamentary Expenses Authority</a> (IPEA), from its quarterly{" "}
          {latest ? (
            <a className="link" href={latest.dataset_url}>
              expenditure data on data.gov.au
            </a>
          ) : (
            "expenditure data on data.gov.au"
          )}{" "}
          (CC BY 4.0). Line items are summed here by quarter and category; IPEA&apos;s site has each trip and claim:{" "}
          <a className="link" href={`${IPEA}?keys=${encodeURIComponent(search)}`}>
            search IPEA for {name}
          </a>
          .
        </p>
        <p>
          Figures cover quarters from July 2022, the start of the 47th Parliament; earlier quarters are published in a different format and
          aren&apos;t loaded. Staff salaries aren&apos;t included. Costs depend heavily on role and location: ministers and office holders
          travel more, and members for large or remote electorates spend more on travel and offices.
        </p>
        <p>
          A claim being listed doesn&apos;t mean it broke the rules. Repayments are shown in the quarter IPEA reported them, which may be
          after the original claim. Later corrections IPEA publishes as adjustments aren&apos;t included.
        </p>
      </div>
    </details>
  );
}
