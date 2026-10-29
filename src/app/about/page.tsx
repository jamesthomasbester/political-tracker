import { getMeta } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default function AboutPage() {
  const meta = getMeta();
  const updated = meta.updated_at ? new Date(meta.updated_at).toLocaleString("en-AU") : "never";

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
          Postcode lookups use{" "}
          <a className="link" href="https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026">
            Australian Bureau of Statistics
          </a>{" "}
          postal areas and 2025 electoral boundaries, weighted by 2021 Census population (CC BY 4.0). Postal areas
          approximate Australia Post postcodes, so for a specific address the{" "}
          <a className="link" href="https://electorate.aec.gov.au/">AEC electorate finder</a> is authoritative.
        </p>
        <p>Last updated: {updated}.</p>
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
          Only gifts above the disclosure threshold have to be named. The rest appear only as a total, shown as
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
          Victoria&apos;s Hansard. Announced candidates are tracked by the{" "}
          <a className="link" href="https://www.tallyroom.com.au/vic2026">Tally Room</a> until the VEC&apos;s official
          list is published.
        </p>
        <p>
          Candidate profiles are written by this site from the sources listed under each one, mostly candidates&apos;
          own pages and official council and parliamentary records. Profiles marked &ldquo;draft&rdquo; haven&apos;t been
          checked by a person yet. Please tell us about any errors.
        </p>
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
    </article>
  );
}
