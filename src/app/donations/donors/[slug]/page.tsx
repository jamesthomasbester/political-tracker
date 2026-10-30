import Link from "next/link";
import { notFound } from "next/navigation";
import { donorHistory, keyFromSlug } from "@/lib/donation-rankings";
import { RECIPIENT_TYPES, entityLabel, fyLabel } from "@/lib/donations";
import { money } from "@/lib/format";
import { Callout, PageHeader, StatStrip } from "@/components/ui";
import { PartyBadge } from "@/components/viz";

export const dynamic = "force-dynamic";

/** Every declared donation from one donor, all years, grouped by financial year. */
export default async function DonorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { rows, names, entity } = donorHistory(keyFromSlug(decodeURIComponent(slug)));
  if (rows.length === 0) notFound();

  const total = rows.reduce((s, r) => s + r.value, 0);
  const years = [...new Set(rows.map((r) => r.financial_year))];
  const recipients = new Set(rows.map((r) => r.recipient));
  const recipientHref = (name: string) => `/donations/recipients/${encodeURIComponent(name)}`;

  return (
    <div className="space-y-10">
      <PageHeader
        crumbs={[{ label: "Donations", href: "/donations" }, { label: "Donors" }, { label: names[0] }]}
        kicker="Donor"
        title={names[0]}
        lede={entity ? entityLabel(entity) : undefined}
        meta={
          names.length > 1 && (
            <p className="text-sm">
              Also written on returns as: {names.slice(1, 8).join("; ")}
              {names.length > 8 ? `; and ${names.length - 8} more` : ""}
            </p>
          )
        }
      />

      <StatStrip
        items={[
          {
            label: "Declared donations, all years",
            value: money(total, true),
            note: `${years.length === 1 ? fyLabel(years[0]) : `${fyLabel(years[years.length - 1])} to ${fyLabel(years[0])}`}`,
          },
          { label: "Recipients", value: String(recipients.size), note: "Each party branch counted separately" },
          { label: "Largest year", value: money(Math.max(...years.map((y) => yearSum(rows, y))), true), note: fyLabel(largestYear(rows, years)) },
        ]}
      />

      <div className="space-y-8">
        {years.map((fy) => {
          const inYear = rows.filter((r) => r.financial_year === fy);
          return (
            <section key={fy} aria-labelledby={`fy-${fy}`} className="border-t border-ink/80 pt-4">
              <div className="flex items-baseline justify-between gap-4">
                <h2 id={`fy-${fy}`} className="serif text-2xl font-semibold">{fyLabel(fy)}</h2>
                <span className="font-semibold tabular">{money(yearSum(rows, fy))}</span>
              </div>
              <ul className="mt-2 divide-y divide-rule">
                {inYear.map((r) => (
                  <li key={r.recipient} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
                    <span className="min-w-0">
                      <Link href={`${recipientHref(r.recipient)}?year=${fy}`} className="link">
                        {r.recipient}
                      </Link>
                      <span className="ml-2 text-sm text-ink-2">
                        {r.recipient_type === "party" ? <PartyBadge name={r.recipient} /> : RECIPIENT_TYPES[r.recipient_type]}
                      </span>
                    </span>
                    <span className="tabular">
                      {money(r.value)}
                      {r.gifts > 1 && <span className="ml-2 text-sm text-ink-2">{r.gifts} gifts</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <Callout>
        <p className="text-sm text-ink-2">
          As declared by the recipients in their AEC annual returns; only gifts above the disclosure threshold have to be
          declared. Spellings that differ only in capitals, punctuation or company suffixes are combined. Gifts to
          candidates on their election returns aren&apos;t included here. Source:{" "}
          <a className="link" href="https://transparency.aec.gov.au">AEC Transparency Register</a>.
        </p>
      </Callout>
    </div>
  );
}

const yearSum = (rows: { financial_year: string; value: number }[], fy: string) =>
  rows.filter((r) => r.financial_year === fy).reduce((s, r) => s + r.value, 0);

const largestYear = (rows: { financial_year: string; value: number }[], years: string[]) =>
  years.reduce((best, y) => (yearSum(rows, y) > yearSum(rows, best) ? y : best), years[0]);
