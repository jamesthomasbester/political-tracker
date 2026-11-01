import { pageMeta } from "@/lib/seo";
import Link from "next/link";
import { getMeta } from "@/lib/queries";
import { formatDate } from "@/lib/format";
import correctionLog from "../../../data/corrections.json";
import { SOURCES, freshness } from "@/lib/freshness";

const corrections = correctionLog as { date: string; page: string; summary: string }[];

export const metadata = pageMeta({
  title: "About the data and methods",
  description: "Where the data on this site comes from, how each figure is calculated, what we record about visits, and how to report a correction.",
  path: "/about",
});

export default function AboutPage() {
  const meta = getMeta();
  const fmt = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";

  return (
    <article className="max-w-3xl space-y-6 text-ink-2">
      <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">About the data</h1>
      <p>
        Every vote shown here is public. This site doesn&apos;t add opinion or commentary. It reorganises the official
        record so it&apos;s easier to search, read and compare.
      </p>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-ink">Where it comes from</h2>
        <p>
          Voting records come from{" "}
          <a className="link" href="https://theyvoteforyou.org.au">They Vote For You</a>, a project of the
          non-partisan OpenAustralia Foundation. It processes the official{" "}
          <a className="link" href="https://www.aph.gov.au/Parliamentary_Business/Hansard">Hansard</a> and{" "}
          <a className="link" href="https://www.aph.gov.au/parliamentary_business/chamber_documents/hor/votes_and_proceedings">
            Votes and Proceedings
          </a>{" "}
          published by the Parliament of Australia.
        </p>
        <p>
          Postcode and suburb lookups use{" "}
          <a className="link" href="https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026">
            Australian Bureau of Statistics
          </a>{" "}
          postal areas, suburbs and localities, and 2025 electoral boundaries, weighted by 2021 Census population
          (CC BY 4.0). Postal areas approximate Australia Post postcodes and suburb boundaries can differ slightly
          from local usage, so for a specific address the{" "}
          <a className="link" href="https://electorate.aec.gov.au/">AEC electorate finder</a> is authoritative.
        </p>
        <p>
          Electorate maps draw the same ABS boundaries over{" "}
          <a className="link" href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> data (© OpenStreetMap
          contributors, ODbL), with map tiles from <a className="link" href="https://openfreemap.org">OpenFreeMap</a>.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="mb-2 text-left font-semibold text-ink">Data freshness</caption>
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-rule">
                <th className="py-1.5 pr-3 font-normal">Data</th>
                <th className="py-1.5 pr-3 font-normal">Last successful import</th>
                <th className="py-1.5 pr-3 font-normal">Status</th>
                <th className="py-1.5 font-normal">Published by source</th>
              </tr>
            </thead>
            <tbody>
              {SOURCES.map((src) => {
                const f = freshness(meta[`${src.key}_attempted_at`], meta[src.success]);
                return (
                  <tr key={src.key} className="border-b border-rule align-top">
                    <td className="py-1.5 pr-3 text-ink">
                      {src.label}
                      <span className="block text-xs text-ink-2">{src.source}</span>
                    </td>
                    <td className="py-1.5 pr-3">{f.status === "never" ? "Never" : fmt(f.succeeded)}</td>
                    <td className="py-1.5 pr-3">
                      {f.status === "failed" ? (
                        <span className="font-semibold text-ink">Last refresh failed ({fmt(f.attempted)}); showing older data</span>
                      ) : f.status === "ok" ? (
                        "OK"
                      ) : (
                        "Not imported"
                      )}
                    </td>
                    <td className="py-1.5">{meta[`${src.key}_source_published_at`] ? fmt(meta[`${src.key}_source_published_at`]) : "Not stated by source"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-ink">Registers of interests</h2>
        <p>
          Declared interests come from{" "}
          <a className="link" href="https://anucybernetics.github.io/peculiar-interests/">Peculiar Interests</a>, an open
          dataset from the ANU Cybernetic Studio (CC BY 4.0). It reads the official House register PDFs and the Senate
          register every night. A few members lodge handwritten statements. These are transcribed automatically and
          marked &ldquo;not yet verified&rdquo; here until a person has checked them, so always check the original
          document, which is linked from each member&apos;s register page.
        </p>
        <p>
          Registers record what is held, not its value. They also rely on members&apos; own declarations and on them
          notifying changes within 28 days.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-ink">Donations</h2>
        <p>
          Donations come from the{" "}
          <a className="link" href="https://transparency.aec.gov.au/">AEC Transparency Register</a>. There are three
          kinds of recipient, and they&apos;re always shown separately: a candidate&apos;s own election campaign, the
          member personally between elections (annual returns), and their party branch. Most major-party candidates
          lodge nil returns because donations go to the party, so the party view is often where the money is.
        </p>
        <p>
          A donor has to be named once their gifts to one recipient total more than the disclosure threshold. The rest appear only as a total, shown as
          &ldquo;not named&rdquo;. Party receipts also include money that isn&apos;t a donation, such as public election
          funding and transfers between branches. These are listed separately and not counted as donations. A donation
          doesn&apos;t mean a donor influenced a vote or decision.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-ink">Elections and candidates</h2>
        <p>
          Results and official candidate lists come from the{" "}
          <a className="link" href="https://results.aec.gov.au/">Australian Electoral Commission</a>. Before nominations
          close, candidates listed for the next election are ones who have been publicly announced, and each links to
          its source. Candidates who aren&apos;t in Parliament have no voting record, so their party&apos;s record is
          shown as context. That&apos;s a guide to how the party votes, not a statement of the candidate&apos;s own
          views.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-ink">State elections</h2>
        <p>
          Victorian results come from the{" "}
          <a className="link" href="https://www.vec.vic.gov.au/results/state-election-results/2022-state-election-results">
            Victorian Electoral Commission
          </a>
          , including by-elections since 2022. Where a winner passed 50% before every preference was counted, final-two
          figures come from the VEC&apos;s indicative full distributions. Sitting members come from the Parliament of
          Victoria&apos;s Hansard, and their office contact details from its{" "}
          <a className="link" href="https://www.parliament.vic.gov.au/contacting-members/download-member-contacts/">member contact lists</a>. Announced candidates are tracked by the{" "}
          <a className="link" href="https://www.tallyroom.com.au/vic2026">Tally Room</a> until the VEC&apos;s official
          list is published.
        </p>
        <p>
          Candidate profiles are written by this site from the sources listed under each one, mostly candidates&apos;
          own pages and official council and parliamentary records. Profiles marked &ldquo;draft&rdquo; haven&apos;t been
          checked by a person yet. Please tell us about any errors.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="serif text-2xl font-semibold text-ink">How figures are calculated</h2>
        <p>
          Figures are either <strong className="text-ink">sourced</strong> (shown as published) or <strong className="text-ink">calculated
          here</strong> by a documented, versioned method.
        </p>
        <dl className="space-y-3">
          <div>
            <dt className="font-semibold text-ink">Sourced from They Vote For You</dt>
            <dd>
              Recorded-vote participation, the &ldquo;voted with party majority&rdquo; figure (from TVFY&apos;s rebellion count), policy
              agreement scores, and each position label (&ldquo;Voted consistently for&rdquo;, &ldquo;Not enough votes to
              say&rdquo;). Labels are TVFY&apos;s own categories, never recomputed from the score.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Votes counted on each policy (calculated, v2)</dt>
            <dd>
              The member&apos;s recorded Aye/No on each division in the policy, compared with the policy&apos;s position on that
              division (which can be Aye or No). A division counts as one they didn&apos;t vote in only if it was held during one
              of their terms in that chamber. Term dates come from{" "}
              <a href="https://github.com/openaustralia/openaustralia-parser/tree/master/data" className="link">
                OpenAustralia&apos;s record of every MP&apos;s and senator&apos;s terms
              </a>
              , compiled by hand from the Parliamentary Handbook. Time as Speaker isn&apos;t counted, because the Speaker
              presides and only has a casting vote (
              <a href="https://en.wikipedia.org/wiki/Speaker_of_the_Australian_House_of_Representatives" className="link">
                dates from the list of Speakers
              </a>
              ). For anyone with no recorded terms, service is inferred from their own votes instead: consecutive votes up to
              180 days apart. Fewer than 3 counted votes is labelled limited evidence.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Terms of service and ministerial roles</dt>
            <dd>
              Dates in Parliament and ministerial and shadow ministerial roles come from{" "}
              <a href="https://github.com/openaustralia/openaustralia-parser/tree/master/data" className="link">
                OpenAustralia&apos;s hand-maintained records
              </a>
              , which follow the Parliamentary Handbook. They are checked against They Vote For You&apos;s list of current
              roles each time the data is refreshed. One documented correction is applied: OpenAustralia dates the first
              Albanese ministry from 1 June 2022, but Anthony Albanese, Richard Marles, Jim Chalmers, Penny Wong and Katy
              Gallagher were sworn in on 23 May 2022 as an interim ministry (
              <a href="https://en.wikipedia.org/wiki/First_Albanese_ministry" className="link">
                First Albanese ministry
              </a>
              , and the Parliamentary Handbook&apos;s ministries table). Corrected dates are marked on member pages.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Photos</dt>
            <dd>
              Member photos come from{" "}
              <a href="https://commons.wikimedia.org/" className="link">
                Wikimedia Commons
              </a>
              , matched to each parliamentarian through their official Parliament ID on Wikidata. Only photos under Creative
              Commons Attribution (including ShareAlike) licences, CC0 or in the public domain are used, and each is credited
              with its author and licence on the member&apos;s page. Members without such a photo, and candidates who
              haven&apos;t been in federal Parliament, are shown with their initials.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Voted differently from party colleagues (calculated, v1)</dt>
            <dd>
              Compares a vote with how the member&apos;s party colleagues voted in the same division, using the party they
              belonged to at the time and excluding the member. Ties, independents, presiding officers and parties with no other
              member voting are never flagged. This doesn&apos;t show that a formal party position existed; free votes look the
              same.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Comparing two members (calculated, v1)</dt>
            <dd>
              Vote agreement and policy comparisons use only divisions both members voted in, and say how many there were. With
              no shared divisions, no comparison is shown. TVFY&apos;s all-years scores appear separately, because they can cover
              different periods for each member.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Donations</dt>
            <dd>
              Amounts are summed as published. Identical-looking receipts (same donor and amount) are kept as separate
              receipts, because the AEC files list them separately and their totals reconcile with the parties&apos; reported
              totals. Where a candidate&apos;s itemised gifts exceed the total on their own return, both figures are shown and
              the difference is flagged. The AEC files don&apos;t distinguish cash from in-kind gifts.
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-ink">What a policy agreement score means</h2>
        <p>
          A policy is a set of divisions (recorded votes) on one issue, each marked with the vote a supporter of the
          policy would cast. A member&apos;s agreement score is the share of those votes where they voted the same way.
          Votes marked &ldquo;strong&rdquo; count more. The scores and policy
          definitions are calculated by They Vote For You.
        </p>
        <p>
          Scores only cover recorded divisions. Many decisions in Parliament pass &ldquo;on the voices&rdquo; without
          a recorded vote, and votes don&apos;t capture everything a member does, so read a score as one piece of
          evidence rather than the full picture.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-ink">Votes against their party</h2>
        <p>
          A vote counts as against their party when a member votes differently from most of their party&apos;s members
          in the same division. In the Australian Parliament this is rare, because most members vote with their party.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-ink">Privacy</h2>
        <p>
          This site uses no cookies, accounts or advertising trackers. To see which pages people use and whether they load
          quickly, your browser reports the pages you open, which outside links you follow, the name of the site that linked
          you here, your country, page speed measurements and any script errors.
        </p>
        <p>
          These reports carry a random visit ID that belongs to one browser tab and is deleted when the tab closes. It lets us
          count visits and see how people move around the site, but it can&apos;t recognise you if you come back, and the
          reports don&apos;t include your IP address.
        </p>
        <p>
          Searches are reported separately, without the visit ID or your country, so they can&apos;t be connected to the rest
          of your visit. In the main search, suburbs, postcodes and addresses aren&apos;t recorded, only that a search
          happened. Member names there, and searches in the votes, policies, interests and donations boxes, are recorded as
          typed, apart from anything that looks like a postcode, phone number or email address.
        </p>
        <p>
          All of this is kept for 90 days and isn&apos;t sent if your browser has Global Privacy Control or Do Not Track
          turned on.
        </p>
        <p>
          The site is hosted on Amazon Web Services, which separately keeps standard request logs. Those include IP addresses
          and the full address of each page requested.
        </p>
      </section>

      <section id="corrections" className="scroll-mt-4 space-y-2">
        <h2 className="text-xl font-semibold text-ink">Contact and corrections</h2>
        <p>
          If you have any questions, or you&apos;ve spotted something that looks wrong, please email{" "}
          <a className="link" href="mailto:support@political-tracker.com">support@political-tracker.com</a>. Vote, election and
          disclosure pages have a &ldquo;Report a correction&rdquo; link that fills in which record you&apos;re looking at.
        </p>
        <p>Corrections to something this site got wrong, as opposed to routine data updates, are listed here.</p>
        {corrections.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5">
            {corrections.map((c) => (
              <li key={`${c.date}-${c.page}`}>
                {formatDate(c.date)}, <Link className="link" href={c.page}>{c.page}</Link>: {c.summary}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2">None logged since this list began on 2 November 2026.</p>
        )}
      </section>
    </article>
  );
}
