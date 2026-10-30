import Link from "next/link";
import fs from "node:fs";
import {
  donationYears,
  donorSlug,
  topCandidates,
  topDonors,
  topRecipients,
  yearTotals,
  type DonorRank,
} from "@/lib/donation-rankings";
import { RECIPIENT_TYPES, entityLabel, fyLabel, type RecipientType } from "@/lib/donations";
import { displayName, money, partyName } from "@/lib/format";
import { BarList, Callout, PageHeader, SegmentedLinks, StatStrip } from "@/components/ui";
import { PartyBadge, partyColor } from "@/components/viz";

export const dynamic = "force-dynamic";

const TOP = 20;
const TYPE_FILTERS: Record<RecipientType, string> = {
  party: "Party branches",
  "associated-entity": "Associated entities",
  "third-party": "Third parties",
  campaigner: "Political campaigners",
  member: "MPs",
};
const THRESHOLDS = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ "data/disclosure-thresholds.json", "utf8")) as {
  source_url: string;
  thresholds: Record<string, number>;
};

type Search = { year?: string; type?: string; party?: string; q?: string };

export default async function DonationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const years = donationYears();
  const fy = sp.year && years.includes(sp.year) ? sp.year : years[0];
  const type = (sp.type && sp.type in RECIPIENT_TYPES ? sp.type : "") as RecipientType | "";
  const hidePartyMoney = sp.party === "hide";
  const q = sp.q?.trim() ?? "";

  if (!fy) {
    return (
      <PageHeader crumbs={[{ label: "Donations" }]} title="Political donations" lede="Donation rankings haven't been loaded yet. They'll appear after the next data update." />
    );
  }

  const totals = yearTotals(fy);
  const donors = topDonors(fy, { excludePartyMoney: hidePartyMoney, q, limit: TOP });
  const recipients = topRecipients(fy, { type: type || undefined, limit: TOP });
  const candidates = topCandidates(15);
  const threshold = THRESHOLDS.thresholds[fy];

  const href = (next: Partial<Search>, hash = "") => {
    const params = new URLSearchParams(
      Object.entries({ year: fy === years[0] ? "" : fy, type, party: hidePartyMoney ? "hide" : "", q, ...next }).filter(([, v]) => v) as [
        string,
        string,
      ][],
    );
    return `/donations${params.size ? `?${params}` : ""}${hash}`;
  };

  return (
    <div className="space-y-12">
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
        {type && <input type="hidden" name="type" value={type} />}
        {hidePartyMoney && <input type="hidden" name="party" value="hide" />}
        <button className="btn-secondary min-h-10 text-sm">Show</button>
      </form>

      <StatStrip
        items={[
          { label: `Declared donations, ${fyLabel(fy)}`, value: money(totals.value, true), note: `${totals.gifts.toLocaleString("en-AU")} donations recorded` },
          { label: "Donors", value: totals.donors.toLocaleString("en-AU"), note: `to ${totals.recipients} recipients` },
          {
            label: "Disclosure threshold",
            value: threshold ? money(threshold) : "—",
            note: threshold ? "Only gifts above this must be declared, so smaller ones are missing" : "Not recorded for this year",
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
            {type && <input type="hidden" name="type" value={type} />}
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
            Each recipient as it lodges returns: every party branch, associated entity and third party separately, never added together.
          </p>
          <div className="mt-4">
            <SegmentedLinks
              active={type || "all"}
              options={[
                { key: "all", label: "All", href: href({ type: "" }, "#recipients") },
                ...(Object.entries(TYPE_FILTERS) as [RecipientType, string][]).map(([k, label]) => ({
                  key: k,
                  label,
                  href: href({ type: k }, "#recipients"),
                })),
              ]}
            />
          </div>
          <div className="mt-5">
            {recipients.length === 0 ? (
              <p className="text-ink-2">No recipients of this kind declared donations in {fyLabel(fy)}.</p>
            ) : (
              <BarList
                items={recipients.map((r) => ({
                  key: r.name,
                  label: r.name,
                  href: `/donations/recipients/${encodeURIComponent(r.name)}${fy === years[0] ? "" : `?year=${fy}`}`,
                  value: r.value,
                  display: money(r.value),
                  color: r.type === "party" ? partyColor(r.name) : undefined,
                  sub: (
                    <>
                      {r.type === "party" ? <PartyBadge name={r.name} /> : RECIPIENT_TYPES[r.type]} · {r.donors}{" "}
                      {r.donors === 1 ? "donor" : "donors"}
                    </>
                  ),
                  subRight: r.donors > 1 ? `Largest: ${truncate(r.top.name, 28)}` : undefined,
                }))}
              />
            )}
          </div>
        </section>
      </div>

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
            Only gifts above the disclosure threshold
            {threshold ? ` (${money(threshold)} in ${fyLabel(fy)})` : ""} must be declared, so many smaller donations are missing,
            and money can be split into amounts under it. <a className="link" href={THRESHOLDS.source_url}>AEC thresholds</a>.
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
      {to}
      {d.entity && <span className="block">{entityLabel(d.entity)}</span>}
    </>
  );
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
