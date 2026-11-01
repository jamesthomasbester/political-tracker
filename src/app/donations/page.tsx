import { isOpenEndedSearch, pageMeta } from "@/lib/seo";
import { TrackSearch } from "@/components/Telemetry";
import Link from "next/link";
import thresholds from "../../../data/disclosure-thresholds.json";
import {
  donationYears,
  donorSlug,
  electionsInYear,
  giftsBefore,
  giftsByMonthOfYear,
  partyIncome,
  topCandidates,
  topDonors,
  topRecipients,
  yearTotals,
  type DonorRank,
  type RecipientRank,
} from "@/lib/donation-rankings";
import { RECIPIENT_TYPES, entityLabel, firstSentence, fyLabel } from "@/lib/donations";
import { displayName, formatDate, money, partyName } from "@/lib/format";
import { BarList, Callout, PageHeader, SegmentedLinks, StatStrip } from "@/components/ui";
import { PartyBadge, partyColor } from "@/components/viz";
import { MonthColumns, PartyIncomeList } from "@/components/DonationCharts";

export const dynamic = "force-dynamic";

const TOP = 20;
const RECIPIENTS_EACH = 10;
// Imported, not read from disk at runtime: only data/tracker.db is shipped with the server.
const THRESHOLDS = thresholds as {
  source_url: string;
  thresholds: Record<string, number>;
};

type Search = { year?: string; party?: string; q?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  return pageMeta({
    title: "Australian political donations: who gives and who gets",
    description: "Who donates to Australian political parties and candidates, ranked by year, from returns published on the AEC Transparency Register.",
    path: "/donations",
    noindex: isOpenEndedSearch(sp.q),
  });
}

export default async function DonationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const years = donationYears();
  const fy = sp.year && years.includes(sp.year) ? sp.year : years[0];
  const hidePartyMoney = sp.party === "hide";
  const q = sp.q?.trim() ?? "";

  if (!fy) {
    return (
      <PageHeader crumbs={[{ label: "Donations" }]} title="Political donations" lede="Donation rankings haven't been loaded yet. They'll appear after the next data update." />
    );
  }

  const totals = yearTotals(fy);
  const donors = topDonors(fy, { excludePartyMoney: hidePartyMoney, q, limit: TOP });
  // Parties apart from campaign groups and other organisations, so a reader can't mistake Climate 200 for a party.
  const parties = topRecipients(fy, { type: "party", limit: RECIPIENTS_EACH });
  const others = topRecipients(fy, { notType: "party", limit: RECIPIENTS_EACH });
  const recipientMax = Math.max(...[...parties, ...others].map((r) => r.value), 1);
  const candidates = topCandidates(15);
  const threshold = THRESHOLDS.thresholds[fy];
  const months = giftsByMonthOfYear(fy);
  const monthTotal = months.reduce((s, m) => s + m.value, 0);
  const elections = electionsInYear(fy);
  const RUN_UP = 90;
  const runUp = elections[0] ? giftsBefore(elections[0].date, RUN_UP, 15) : [];
  const income = partyIncome(fy, 12);
  const recipientHref = (name: string) => `/donations/recipients/${encodeURIComponent(name)}${fy === years[0] ? "" : `?year=${fy}`}`;

  const href = (next: Partial<Search>, hash = "") => {
    const params = new URLSearchParams(
      Object.entries({ year: fy === years[0] ? "" : fy, party: hidePartyMoney ? "hide" : "", q, ...next }).filter(([, v]) => v) as [
        string,
        string,
      ][],
    );
    return `/donations${params.size ? `?${params}` : ""}${hash}`;
  };

  return (
    <div className="space-y-12">
      {q && <TrackSearch area="donors" term={q} results={donors.length} />}
      <PageHeader
        crumbs={[{ label: "Donations" }]}
        kicker="Federal · AEC annual disclosure returns"
        title="Who gives, and who gets"
        lede="The biggest declared political donations each financial year: who gave the most, and which parties, associated entities, third parties and MPs received the most."
      />

      <form action="/donations" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">Financial year</span>
          <select name="year" defaultValue={fy} className="field min-h-10">
            {years.map((y) => (
              <option key={y} value={y}>
                {fyLabel(y)}
                {y === years[0] ? " (latest)" : ""}
              </option>
            ))}
          </select>
        </label>
        {hidePartyMoney && <input type="hidden" name="party" value="hide" />}
        <button className="btn-secondary min-h-10 text-sm">Show</button>
      </form>

      <StatStrip
        items={[
          { label: `Declared donations, ${fyLabel(fy)}`, value: money(totals.value, true), note: `${totals.gifts.toLocaleString("en-AU")} receipts declared` },
          { label: "Donors", value: totals.donors.toLocaleString("en-AU"), note: `to ${totals.recipients} recipients` },
          {
            label: "Disclosure threshold",
            value: threshold ? money(threshold) : "—",
            note: threshold ? "Donors who give a recipient more than this in a year must be declared" : "Not recorded for this year",
          },
        ]}
      />

      <div className="grid items-start gap-12 lg:grid-cols-2 lg:gap-10">
        <section aria-labelledby="donors-h" id="donors" className="scroll-mt-4 border-t border-ink/80 pt-5">
          <h2 id="donors-h" className="serif text-3xl font-semibold">Who gave the most</h2>
          <p className="mt-1 text-sm text-ink-2">
            Donors ranked by what recipients declared receiving from them in {fyLabel(fy)}, across every recipient.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <SegmentedLinks
              active={hidePartyMoney ? "hide" : "all"}
              options={[
                { key: "all", label: "All donors", href: href({ party: "" }, "#donors") },
                { key: "hide", label: "Exclude party money", href: href({ party: "hide" }, "#donors") },
              ]}
            />
          </div>
          {hidePartyMoney && (
            <p className="mt-2 text-sm text-ink-2">
              Hiding gifts from registered parties and their associated entities, which move money within a party rather than
              bring in new money. Party branches named informally on a return (such as &ldquo;QLD Branch ALP&rdquo;) can&apos;t be
              recognised and still show.
            </p>
          )}
          <form action="/donations#donors" className="mt-3 flex max-w-md gap-2">
            {fy !== years[0] && <input type="hidden" name="year" value={fy} />}
            {hidePartyMoney && <input type="hidden" name="party" value="hide" />}
            <label className="sr-only" htmlFor="donor-q">
              Search donors
            </label>
            <input id="donor-q" name="q" defaultValue={q} placeholder="Search donors, e.g. Woodside" className="field min-h-10 min-w-0 flex-1" />
            <button className="btn-secondary min-h-10 text-sm">Search</button>
          </form>
          <div className="mt-5">
            {donors.length === 0 ? (
              <p className="text-ink-2">No donors{q ? ` matching “${q}”` : ""} in {fyLabel(fy)}.</p>
            ) : (
              <BarList
                items={donors.map((d) => ({
                  key: d.key,
                  label: d.name,
                  href: `/donations/donors/${donorSlug(d.key)}`,
                  value: d.value,
                  display: money(d.value),
                  sub: donorSub(d),
                  subRight: d.received > 0 ? `Also received ${money(d.received, true)}` : undefined,
                }))}
              />
            )}
          </div>
        </section>

        <section aria-labelledby="recipients-h" id="recipients" className="scroll-mt-4 border-t border-ink/80 pt-5">
          <h2 id="recipients-h" className="serif text-3xl font-semibold">Who received the most</h2>
          <p className="mt-1 text-sm text-ink-2">
            Each recipient as it lodges returns, so every party branch is listed separately and nothing is added together. Bars in
            both lists share one scale.
          </p>

          <h3 className="mt-6 text-xl font-semibold">Parties</h3>
          <p className="mt-0.5 text-sm text-ink-2">Registered parties, by branch.</p>
          <div className="mt-4">
            <RecipientBars rows={parties} max={recipientMax} href={recipientHref} />
          </div>

          <h3 className="mt-10 text-xl font-semibold">Campaign groups and other organisations</h3>
          <p className="mt-0.5 text-sm text-ink-2">
            Recipients that aren&apos;t registered parties. Third-party and political campaigners are organisations that spend on
            election campaigning, such as Climate 200, Advance Australia, unions and lobby groups (&ldquo;political campaigner&rdquo;
            is the AEC&apos;s term once that spending is large). Associated entities operate for a party; MPs lodge their own returns.
          </p>
          <div className="mt-4">
            <RecipientBars rows={others} max={recipientMax} href={recipientHref} />
          </div>
        </section>
      </div>

      {monthTotal > 0 && (
        <section aria-labelledby="when" className="border-t border-ink/80 pt-5">
          <h2 id="when" className="serif text-3xl font-semibold">When donations were made</h2>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">
            Gifts by month in {fyLabel(fy)}, as donors reported them in their own returns: {money(monthTotal, true)}. That&apos;s a
            separate source from the rankings above, which use what recipients declared ({money(totals.value, true)}). Only
            donors&apos; returns give a date for each gift, and the two sources don&apos;t always match, so they&apos;re never added.
          </p>
          <div className="mt-8 max-w-4xl">
            <MonthColumns
              months={months}
              caption={`Donor-reported gifts by month, ${fyLabel(fy)}`}
              markers={elections.map((e) => ({
                date: e.date,
                label: `Polling day, ${new Date(e.date + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}`,
              }))}
            />
          </div>

          {runUp.length > 0 && (
            <div className="mt-8 max-w-4xl">
              <h3 className="text-xl font-semibold">Largest gifts in the {RUN_UP} days before the {elections[0].name}</h3>
              <ul className="mt-2 divide-y divide-rule border-y border-rule">
                {runUp.map((g, i) => (
                  <li key={i} className="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-baseline gap-x-4 py-2">
                    <span className="text-sm text-ink-2 tabular">{formatDate(g.date)}</span>
                    <span className="min-w-0">
                      <Link href={`/donations/donors/${donorSlug(g.donor_key)}`} className="link font-medium">
                        {g.donor}
                      </Link>
                      <span className="block text-sm text-ink-2">to {g.recipient}</span>
                    </span>
                    <span className="font-semibold tabular">{money(g.value)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {income.length > 0 && (
        <section aria-labelledby="income" className="border-t border-ink/80 pt-5">
          <h2 id="income" className="serif text-3xl font-semibold">Where party money came from</h2>
          <p className="mt-1 mb-5 max-w-3xl text-sm text-ink-2">
            Each party branch&apos;s total receipts in {fyLabel(fy)}, split by source. Public funding is money from federal and state
            electoral commissions. &ldquo;Not itemised&rdquo; is the part of the total the return doesn&apos;t break down by payer,
            mostly amounts under the disclosure threshold. Money moving between branches of one party counts as income to each.
          </p>
          <div className="max-w-4xl">
            <PartyIncomeList rows={income} recipientHref={recipientHref} />
          </div>
        </section>
      )}

      {candidates && candidates.rows.length > 0 && (
        <section aria-labelledby="candidates" className="border-t border-ink/80 pt-5">
          <h2 id="candidates" className="serif text-3xl font-semibold">Candidates who received the most</h2>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">
            Gifts declared on candidates&apos; own election returns for the {candidates.event}. These are separate from the annual
            returns above: money given to a candidate&apos;s party or campaign company is counted there instead.
          </p>
          <div className="mt-5 max-w-3xl">
            <BarList
              items={candidates.rows.map((c) => ({
                key: `${c.recipient}|${c.electorate}`,
                label: displayName(c.recipient),
                href: c.person_id ? `/members/${c.person_id}/donations` : undefined,
                value: c.value,
                display: money(c.value),
                sub: (
                  <>
                    {c.electorate ? `${c.electorate}${c.state ? `, ${c.state}` : ""}` : c.state} ·{" "}
                    {c.party ? partyName(c.party) : "Independent"}
                  </>
                ),
                subRight: `${c.donor_count} ${c.donor_count === 1 ? "donor" : "donors"}`,
              }))}
            />
          </div>
        </section>
      )}

      <Callout>
        <p className="font-semibold">Reading these figures</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
          <li>
            A donor must be declared once their gifts to one recipient in a year total more than the disclosure threshold
            {threshold ? ` (${money(threshold)} in ${fyLabel(fy)})` : ""}. Donors who give less are missing, and money can be
            spread across branches or entities to stay under it. One receipt line can cover several gifts. <a className="link" href={THRESHOLDS.source_url}>AEC thresholds</a>.
          </li>
          <li>
            Counted only where the recipient declared the receipt as a donation. Public election funding, investment income,
            loans and other receipts are left out.
          </li>
          <li>
            Money can be counted more than once as it moves: a donor gives to a third party such as Climate 200, which gives to
            candidates&apos; campaigns, or a party branch passes money to its national office. &ldquo;Also received&rdquo; marks donors
            that were recipients too.
          </li>
          <li>
            The same donor can be spelled differently on different returns. Spellings that differ only in capitals, punctuation
            or company suffixes (&ldquo;Pty Ltd&rdquo;) are combined; nothing else is. Donors aren&apos;t classified by industry.
          </li>
          <li>
            Descriptions of donors are from Wikipedia (CC BY-SA 4.0), each linked to its article. They appear only where we
            checked that the article is about that donor, not a namesake, owner or parent company.
          </li>
          <li>
            Source: <a className="link" href="https://transparency.aec.gov.au">AEC Transparency Register</a>, as declared by recipients.
            Annual returns for a financial year are published the following February.
          </li>
        </ul>
      </Callout>
    </div>
  );
}

function donorSub(d: DonorRank) {
  const to =
    d.recipients.length === 1 ? `To ${d.recipients[0].name}` : `To ${d.recipients.length} recipients, most to ${d.recipients[0].name}`;
  return (
    <>
      {d.summary && (
        <span className="mb-1 block text-ink">
          {firstSentence(d.summary.extract)}{" "}
          <a href={d.summary.url} className="link text-xs text-ink-2">
            Wikipedia
          </a>
        </span>
      )}
      {to}
      {d.entity && <span className="block">{entityLabel(d.entity)}</span>}
    </>
  );
}

function RecipientBars({ rows, max, href }: { rows: RecipientRank[]; max: number; href: (name: string) => string }) {
  if (rows.length === 0) return <p className="text-ink-2">None declared donations this year.</p>;
  return (
    <BarList
      max={max}
      items={rows.map((r) => ({
        key: r.name,
        label: r.name,
        href: href(r.name),
        value: r.value,
        display: money(r.value),
        color: r.type === "party" ? partyColor(r.name) : undefined,
        sub: (
          <>
            {r.type === "party" ? <PartyBadge name={r.name} /> : RECIPIENT_TYPES[r.type]} · {r.donors} {r.donors === 1 ? "donor" : "donors"}
          </>
        ),
        subRight: r.donors > 1 ? `Largest: ${truncate(r.top.name, 28)}` : undefined,
      }))}
    />
  );
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
