import { pageMeta } from "@/lib/seo";
import { ReportCorrection } from "@/components/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { donorSlug, entityFinances, isPartyMoney, recipientHistory } from "@/lib/donation-rankings";
import { RECIPIENT_TYPES, entityLabel, fyLabel } from "@/lib/donations";
import { money } from "@/lib/format";
import { Callout, PageHeader, SegmentedLinks, StatStrip } from "@/components/ui";
import { PartyBadge } from "@/components/viz";
import { DonorRows } from "@/components/DonorRows";
import { IncomeBar } from "@/components/DonationCharts";

export const dynamic = "force-dynamic";

const YEAR_LINKS = 6;

/** Declared donations to one recipient (party branch, associated entity, third party or MP), by year. */
export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  const name = decodeURIComponent((await params).name);
  const { type, years } = recipientHistory(name);
  if (!type || years.length === 0) return {};
  return pageMeta({
    title: `Donations to ${name}`,
    description: `Who donated to ${name}, by financial year, as declared in its returns to the AEC. Latest year: ${fyLabel(years[0].fy)}.`,
    path: `/donations/recipients/${encodeURIComponent(name)}`,
  });
}

export default async function RecipientPage({ params, searchParams }: { params: Promise<{ name: string }>; searchParams: Promise<{ year?: string }> }) {
  const name = decodeURIComponent((await params).name);
  const { year } = await searchParams;
  const { type, years } = recipientHistory(name);
  if (!type || years.length === 0) notFound();

  const current = years.find((y) => y.fy === year) ?? years[0];
  const total = current.donors.reduce((s, d) => s + d.value, 0);
  const fromParty = current.donors.filter((d) => isPartyMoney(d.entity)).reduce((s, d) => s + d.value, 0);
  const base = `/donations/recipients/${encodeURIComponent(name)}`;
  const finances = entityFinances(name, current.fy);

  return (
    <div className="space-y-10">
      <PageHeader
        crumbs={[{ label: "Donations", href: "/donations" }, { label: "Recipients" }, { label: name }]}
        kicker={RECIPIENT_TYPES[type]}
        title={name}
        meta={type === "party" ? <PartyBadge name={name} /> : undefined}
      />

      <div className="space-y-2">
        <p className="text-sm font-semibold">Financial year</p>
        <SegmentedLinks
          active={current.fy}
          options={years.slice(0, YEAR_LINKS).map((y, i) => ({ key: y.fy, label: fyLabel(y.fy), href: i === 0 ? base : `${base}?year=${y.fy}` }))}
        />
        {years.length > YEAR_LINKS && (
          <p className="text-sm text-ink-2">
            Earlier:{" "}
            {years.slice(YEAR_LINKS).map((y, i) => (
              <span key={y.fy}>
                {i > 0 && ", "}
                <Link className="link" href={`${base}?year=${y.fy}`}>
                  {fyLabel(y.fy)}
                </Link>
              </span>
            ))}
          </p>
        )}
      </div>

      <StatStrip
        items={[
          { label: `Declared donations, ${fyLabel(current.fy)}`, value: money(total, true) },
          { label: "Donors", value: String(current.donors.length) },
          {
            label: "From parties and associated entities",
            value: total ? `${Math.round((fromParty / total) * 100)}%` : "—",
            note: "Party money moving within the party, where the donor could be identified",
          },
        ]}
      />

      {finances && (
        <section aria-labelledby="income" className="max-w-4xl border-t border-ink/80 pt-5">
          <h2 id="income" className="serif text-2xl font-semibold">Money in and out, {fyLabel(current.fy)}</h2>
          <p className="mt-1 mb-4 text-sm text-ink-2">
            Total receipts of {money(finances.income.total)}, by source. Donations are a part of this; public funding is money from
            electoral commissions, and &ldquo;Not itemised&rdquo; is the part the return doesn&apos;t break down by payer.
          </p>
          <IncomeBar income={finances.income} detailed />
          <dl className="mt-5 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-3 border-b border-rule pb-1.5">
              <dt className="text-ink-2">Total payments</dt>
              <dd className="tabular">{money(finances.income.payments)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-rule pb-1.5">
              <dt className="text-ink-2">Debts at 30 June</dt>
              <dd className="tabular">{money(finances.income.debts)}</dd>
            </div>
          </dl>
          {finances.creditors.length > 0 && (
            <div className="mt-5">
              <h3 className="font-semibold">Largest debts, by creditor</h3>
              <ul className="mt-1 divide-y divide-rule">
                {finances.creditors.map((c) => (
                  <li key={c.creditor} className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
                    <span>
                      {c.creditor}
                      {c.institution && <span className="ml-2 text-xs text-ink-2">{c.institution}</span>}
                    </span>
                    <span className="tabular">{money(c.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="donors" className="max-w-4xl border-t border-ink/80 pt-5">
        <h2 id="donors" className="serif mb-4 text-2xl font-semibold">Donors in {fyLabel(current.fy)}</h2>
        <DonorRows
          total={total}
          shareLabel={`of declared donations to ${name} in ${fyLabel(current.fy)}`}
          rows={current.donors.map((d) => ({
            key: d.key,
            name: (
              <Link href={`/donations/donors/${donorSlug(d.key)}`} className="link">
                {d.name}
              </Link>
            ),
            value: d.value,
            note: [d.entity && entityLabel(d.entity), d.gifts > 1 && `${d.gifts} gifts`].filter(Boolean).join(" · ") || undefined,
            muted: isPartyMoney(d.entity),
          }))}
        />
      </section>

      <Callout>
        <p className="text-sm text-ink-2">
          Only receipts {name} declared as donations in its AEC annual return, from donors who gave it more than the disclosure threshold in the year.
          Grey rows are gifts from registered parties and their associated entities. Source:{" "}
          <a className="link" href="https://transparency.aec.gov.au">AEC Transparency Register</a>.
        </p>
      </Callout>
      <ReportCorrection record={`Recipient: ${name}`} path={base} />
    </div>
  );
}
