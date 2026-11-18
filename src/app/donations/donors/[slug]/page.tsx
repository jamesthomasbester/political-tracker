import { TrackOpen } from "@/components/Telemetry";
import Link from "next/link";
import { notFound } from "next/navigation";
import { donorGifts, donorHistory, electionsInYear, keyFromSlug } from "@/lib/donation-rankings";
import { RECIPIENT_TYPES, entityLabel, fyLabel } from "@/lib/donations";
import { formatDate, money } from "@/lib/format";
import { Callout, PageHeader, ReportCorrection, StatStrip } from "@/components/ui";
import { PartyBadge } from "@/components/viz";
import { clip, pageMeta } from "@/lib/seo";

/** Too many to prerender without making the build slow and the image large, so each renders on first visit and is then cached until the next build. */
export function generateStaticParams() {
  return [];
}

const RUN_UP = 90;
const OPEN_YEARS = 5;

type GiftRow = ReturnType<typeof donorGifts>[number];

/** The latest gift with a date on it, which is what a donor page leads with. */
const latestDatedGift = (gifts: GiftRow[]) =>
  gifts.filter((g) => g.date).reduce<GiftRow | null>((latest, g) => (!latest || g.date! > latest.date! ? g : latest), null);

/** The record in a sentence or two: what was declared, and the latest dated gift with its recipient. */
function donorLead(total: number, recipientCount: number, gifts: GiftRow[]): string {
  const parts: string[] = [];
  if (recipientCount > 0) {
    parts.push(`Recipients have declared ${money(total, true)} from this donor, to ${recipientCount} ${recipientCount === 1 ? "recipient" : "recipients"}, in their annual returns to the AEC.`);
  }
  const latest = latestDatedGift(gifts);
  if (latest) parts.push(`The latest dated gift in the donor's own returns is ${money(latest.value)} to ${latest.recipient} on ${formatDate(latest.date!)}.`);
  return parts.join(" ");
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const key = keyFromSlug(decodeURIComponent(slug));
  const { rows, names } = donorHistory(key);
  const gifts = donorGifts(key);
  if (rows.length === 0 && gifts.length === 0) return {};
  const name = names[0] ?? gifts[0].donor;
  const total = rows.reduce((s, r) => s + r.value, 0);
  const lead = donorLead(total, new Set(rows.map((r) => r.recipient)).size, gifts);
  return pageMeta({
    title: `${name} political donations in Australia`,
    description: clip(`${name}: ${lead}`),
    path: `/donations/donors/${slug}`,
  });
}

/**
 * One donor, all years: what recipients declared receiving from them, and beside it the dated
 * gifts the donor reported in its own returns. The two sources are shown apart, never added.
 */
export default async function DonorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const key = keyFromSlug(decodeURIComponent(slug));
  const { rows, names: declaredNames, entity, summary } = donorHistory(key);
  const gifts = donorGifts(key);
  if (rows.length === 0 && gifts.length === 0) notFound();
  const names = declaredNames.length ? declaredNames : [...new Set(gifts.map((g) => g.donor))];

  const total = rows.reduce((s, r) => s + r.value, 0);
  const giftTotal = gifts.reduce((s, g) => s + g.value, 0);
  const years = [...new Set([...rows, ...gifts].map((r) => r.financial_year))].sort().reverse();
  const recipients = new Set(rows.map((r) => r.recipient));
  const recipientHref = (name: string) => `/donations/recipients/${encodeURIComponent(name)}`;

  const renderYear = (fy: string) => {
    const inYear = rows.filter((r) => r.financial_year === fy);
    const giftsInYear = gifts.filter((g) => g.financial_year === fy);
    const elections = electionsInYear(fy);
    return (
      <section key={fy} aria-labelledby={`fy-${fy}`} className="border-t border-ink/80 pt-4">
        <h2 id={`fy-${fy}`} className="serif text-2xl font-semibold">
          {fyLabel(fy)}
        </h2>
        <div className="mt-3 grid items-start gap-8 lg:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-1.5">
              <h3 className="font-semibold">Declared by recipients</h3>
              <span className="font-semibold tabular">{inYear.length ? money(yearSum(rows, fy)) : "—"}</span>
            </div>
            {inYear.length === 0 && (
              <p className="py-2 text-sm text-ink-2">No recipient declared a donation from this name in {fyLabel(fy)}.</p>
            )}
            <ul className="divide-y divide-rule">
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
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-1.5">
              <h3 className="font-semibold">Reported by the donor, with dates</h3>
              <span className="font-semibold tabular">{giftsInYear.length ? money(yearSum(giftsInYear, fy)) : "—"}</span>
            </div>
            {giftsInYear.length === 0 && <p className="py-2 text-sm text-ink-2">No donor return under this name for {fyLabel(fy)}.</p>}
            <ul className="divide-y divide-rule">
              {giftsInYear.map((g, i) => {
                const before = g.date
                  ? elections.find((e) => e.date > g.date! && Date.parse(e.date) - Date.parse(g.date!) <= RUN_UP * 86_400_000)
                  : undefined;
                const days = before && g.date ? Math.round((Date.parse(before.date) - Date.parse(g.date)) / 86_400_000) : 0;
                return (
                  <li key={i} className="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2 text-sm">
                    <span className="text-ink-2 tabular">
                      {g.date ? (
                        formatDate(g.date)
                      ) : g.date_lodged ? (
                        <span title={`Lodged as ${g.date_lodged}, which is outside ${fyLabel(fy)}`}>
                          {formatDate(g.date_lodged)}
                          <span className="block text-xs">Outside the year, not used</span>
                        </span>
                      ) : (
                        "No date"
                      )}
                    </span>
                    <span className="min-w-0">
                      {g.recipient}
                      {before && (
                        <span className="block text-xs text-ink-2">
                          {days} {days === 1 ? "day" : "days"} before the {before.name}
                        </span>
                      )}
                    </span>
                    <span className="tabular">{money(g.value)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-10">
      <TrackOpen type="donor" label={names[0]} />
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

      <p className="max-w-3xl text-lg leading-relaxed">
        {donorLead(total, recipients.size, gifts)} Source:{" "}
        <a className="link" href="https://transparency.aec.gov.au">AEC Transparency Register</a>.
      </p>

      <StatStrip
        items={[
          {
            label: "Declared by recipients, all years",
            value: rows.length ? money(total, true) : "—",
            note: rows.length
              ? `To ${recipients.size} ${recipients.size === 1 ? "recipient" : "recipients"}`
              : "No recipient declared a donation from this name",
          },
          {
            label: "Reported by the donor, all years",
            value: gifts.length ? money(giftTotal, true) : "—",
            note: gifts.length ? `${gifts.length} dated ${gifts.length === 1 ? "gift" : "gifts"}` : "No donor return found under this name",
          },
          {
            label: "Years",
            value: String(years.length),
            note: years.length === 1 ? fyLabel(years[0]) : `${fyLabel(years[years.length - 1])} to ${fyLabel(years[0])}`,
          },
        ]}
      />

      {summary && (
        <section aria-labelledby="about-donor" className="max-w-3xl">
          <h2 id="about-donor" className="font-semibold">About this donor</h2>
          <p className="mt-1 text-ink-2">{summary.extract}</p>
          <p className="mt-2 text-xs text-ink-2">
            From the Wikipedia article{" "}
            <a className="link" href={summary.url}>
              &ldquo;{summary.title}&rdquo;
            </a>
            , available under{" "}
            <a className="link" href="https://creativecommons.org/licenses/by-sa/4.0/">
              CC BY-SA 4.0
            </a>
            . Matched to this donor by hand.
          </p>
        </section>
      )}

      <div className="space-y-8">
        {years.slice(0, OPEN_YEARS).map(renderYear)}
        {years.length > OPEN_YEARS && (
          <details className="border-t border-ink/80 pt-4">
            <summary className="cursor-pointer font-semibold">
              Earlier years: {fyLabel(years[years.length - 1])} to {fyLabel(years[OPEN_YEARS])}
            </summary>
            <div className="mt-4 space-y-8">{years.slice(OPEN_YEARS).map(renderYear)}</div>
          </details>
        )}
      </div>

      <Callout>
        <p className="text-sm text-ink-2">
          &ldquo;Declared by recipients&rdquo; is from the annual returns of the parties, entities and MPs who received the money;
          &ldquo;Reported by the donor&rdquo; is from the donor&apos;s own annual returns, the only source with a date on each gift. They
          often differ (timing, how a gift is split or named, or a return not lodged), so they&apos;re shown side by side and never added. A
          gift must be reported once the donor&apos;s gifts to that recipient in the year total more than the disclosure threshold. Dates
          outside the return&apos;s financial year (usually typos) are shown as lodged but not used. Spellings that differ only in capitals,
          punctuation or company suffixes are combined. Source:{" "}
          <a className="link" href="https://transparency.aec.gov.au">
            AEC Transparency Register
          </a>
          .
        </p>
      </Callout>
      <ReportCorrection record={`Donor: ${names[0]}`} path={`/donations/donors/${slug}`} />
    </div>
  );
}

const yearSum = (rows: { financial_year: string; value: number }[], fy: string) =>
  rows.filter((r) => r.financial_year === fy).reduce((s, r) => s + r.value, 0);
