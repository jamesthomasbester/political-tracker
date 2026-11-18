# Political Tracker

Helping Australians understand their federal MP: how they vote, where they stand on issues, and how they
compare with other members.

## Quick start

```bash
npm install
cp .env.example .env          # add your They Vote For You API key
npm run ingest                # ~30 min first run; later runs reuse data/cache
npm run dev                   # http://localhost:3000
```

`npm run ingest` loads everything: votes and policies (They Vote For You), registers of interests, election
results and candidates, and postcodes. You can refresh parts on their own:

- `npm run ingest:interests`: registers of interests (a few seconds; the source updates nightly)
- `npm run ingest:elections`: AEC results, the official candidate list, and `data/candidates.csv`
- `npm run ingest:donations`: AEC Transparency Register (a few seconds; run after `ingest:elections`)
- `npm run ingest:expenses`: IPEA expense reports from data.gov.au (about 15 seconds the first time, then
  only changed quarters are downloaded; sums are cached in `data/cache/ipea/`)

Ingest options:

- `--since 2022-07-01`: earliest date for individual division votes (default `2022-07-01`)
- `--skip-divisions`: only refresh members and policy scores (fast, about 3 min)

## What's here

| Page | What it shows |
| --- | --- |
| `/` | Find your member and senators by suburb or postcode, or members by name or electorate; each chamber's composition by party |
| `/members/[id]` | Attendance, votes against their party, declared interests, last election result, position on every policy, recent votes |
| `/members/[id]/donations` | Their own candidate and annual returns, plus their party branch's donors, each shown as a separate recipient |
| `/members/[id]/interests` | Their full register of interests, plus every change notified since |
| `/members/[id]/expenses` | Work expenses claimed since July 2022 (IPEA), by category and quarter, beside the median for their chamber |
| `/interests` | Search every parliamentarian's declarations (e.g. "Qantas"), category overview, latest declarations |
| `/donations` | Who gave and who received the most declared donations each financial year (AEC annual returns); donor-reported gifts by month with the largest in the 90 days before polling day; where each party branch's money came from; candidates' election-return gifts |
| `/donations/donors/[slug]` | One donor, all years: what recipients declared beside the dated gifts the donor reported itself (never added together) |
| `/donations/recipients/[name]` | A party branch, associated entity, third party or MP's declared donors by year, plus income by source, payments and debts by creditor |
| `/electorates/[name]` | Sitting member, next-election candidates, last result (first preferences and final two), postcodes |
| `/elections` | Upcoming elections, next-election candidates, and every federal seat ranked by margin |
| `/elections/vic-2026` | Victorian state election: key dates, postcode finder, all 88 districts by margin, who's running |
| `/elections/vic-2026/[district]` | ABC-style seat guide: last result (first preferences and final two), sitting member, 2026 candidates with sourced profiles |
| `/parties/[slug]` | A party's average voting record on every policy, as context for candidates without their own record |
| `/compare?a=&b=` | How often two members vote together, their biggest policy differences, recent votes where they split |
| `/policies`, `/policies/[id]` | How each party's members line up on an issue, and the votes behind it |
| `/divisions`, `/divisions/[id]` | Recent recorded votes, with results by party and how every member voted |

## How it works

```
They Vote For You API ──► scripts/ingest.ts ──► data/tracker.db (SQLite) ──► Next.js server components
```

- `src/lib/db.ts`: schema and connections (read-only for the app)
- `src/lib/queries.ts`: every SQL query the pages use
- `src/components/viz.tsx`: chart primitives (agreement tracks, stacked bars, stat tiles)
- Colours are tokens in `src/app/globals.css`, with separate light and dark values. Party colours always
  appear next to the party name, never as colour alone. The 7-step agreement scale is diverging
  (red ↔ grey ↔ blue), and both arms have been checked for even lightness steps.

## Postcode and suburb lookup

`data/postcodes.csv` maps each postcode to the electorates it overlaps, with the share of its residents in
each; `data/suburbs.csv` does the same for suburbs and localities (ABS SAL 2021). They're committed to the repo, and `npm run ingest` (or `npm run load:postcodes`) loads it into SQLite.

To rebuild it, for example after an electoral redistribution, run `npm run build:postcodes` (needs
[uv](https://docs.astral.sh/uv/)). The script downloads ABS Mesh Block allocation files for postal areas
(POA 2021) and electorates (CED 2025), joins them, and weights each postcode–electorate pair by 2021 Census
population. To move to new boundaries, change the CED file in `scripts/build_postcodes.py`.

Limitations: ABS postal areas approximate Australia Post postcodes, and PO-box-only postcodes aren't included.

## Donor descriptions

Donors on `/donations` show the lead of their Wikipedia article (CC BY-SA 4.0, credited and linked), fetched at
ingest by `scripts/ingest-donor-summaries.ts`. Only donors listed in `data/donor-wikipedia.json` get one, and every
entry there was checked by hand: Wikipedia search alone matched about half the top donors to the wrong article
(a namesake, an owner, or something unrelated). To add more, run `npx tsx scripts/donors/propose-wikipedia.ts 200`,
check each proposal, and add only articles about the donor itself. The ingest skips any article that has since
become a disambiguation page or redirects elsewhere, and logs it.

## Electorate maps

Electorate and district pages draw the boundary from `public/boundaries/{federal,vic}/<slug>.json`, simplified
GeoJSON outlines built from the ABS digital boundary files by `npm run build:boundaries` (needs uv). They're
committed, so rebuild only after a redistribution. The base map is OpenStreetMap data with free
[OpenFreeMap](https://openfreemap.org) tiles via MapLibre, so there's no API key.
Where a postcode is split, the site lists every electorate and links to the AEC electorate finder.

## Victorian state election 2026

Everything lives in `data/vic/` (committed) and loads with `npm run ingest:vic`, which doesn't need the network.

| File | Source | Refresh with |
| --- | --- | --- |
| `results.json` | VEC 2022 district results, plus by-elections since then; final-two counts from the VEC's indicative distributions | `npx tsx scripts/vic/fetch-results.ts` then `uv run scripts/vic/fill_tcp.py` (only when there's a new by-election) |
| `members.json` | Current members, from the Hansard members list (corrected edition, 15 Oct 2026) | Edit by hand when a seat changes |
| `candidates.json` | Announced candidates from the Tally Room seat guides, plus our researched profiles; after nominations close, the VEC's official list with ballot positions | Before: `npx tsx scripts/vic/fetch-candidates.ts` (keeps profiles), then `npx tsx scripts/vic/check-links.ts`. After: `npx tsx scripts/vic/import-nominations.ts` (below) |
| `election.json` | Key dates from the VEC, and the "How to vote" section's links and instructions (`voting`) | Edit by hand (below) |
| `../postcodes-vic.csv` | ABS state districts (SED 2025) by 2021 Census population | `npm run build:postcodes` |
| `how-to-vote-cards.json` | The VEC's list of registered how-to-vote cards for each district: who registered each, its number and type, and a link to the VEC's copy (the cards aren't downloaded) | `npx tsx scripts/vic/fetch-htv-cards.ts` (the VEC updates its list twice a day until 20 November) |
| `htv-preferences.json` | The lower-house order each card recommends, read from the PDF's text (cards are cached in `data/cache/htv/`, not committed). Only orders marked reviewed in the local editor at `/admin/preferences` are published | `npx tsx scripts/vic/extract-htv-preferences.ts` after fetching the cards (needs poppler's `pdftotext`) |
| `live-results.json` | 2026 results from each VEC district results page, during and after the count (not there before) | `npm run results:vic` (below) |

**Candidate profiles.** Each one is written in our own words, so nothing is copied from the ABC or others,
and each lists its sources. New profiles are saved with `"reviewed": false` and shown as "Draft profile ·
not yet reviewed" until a person checks them against the sources and sets `"reviewed": true`. No photos are
used, because candidate photos are copyrighted; the cards show initials instead.

**After nominations close** (12 noon, 9 November 2026), the VEC draws ballot positions and publishes the
official list. Save it as a CSV (one row per candidate: district, ballot position, name, party; the usual
header spellings are recognised) and import it:

```bash
npx tsx scripts/vic/import-nominations.ts vec-candidates.csv --source <VEC page for the list> --dry-run
npx tsx scripts/vic/import-nominations.ts vec-candidates.csv --source <VEC page for the list>
npm run ingest:vic
```

The import refuses a list with an unknown district, a gap in ballot positions or a district left out
(`--partial` allows the last). Announced candidates are matched by name within their district and keep
their profiles; where the names differ ("Tim" announced, "Timothy" on the ballot) the dry run lists the
match so you can check it. Anyone announced who didn't nominate is flagged `no_longer_listed`, not deleted.
Pages then list candidates in ballot paper order, and `fetch-candidates.ts` stops running, so Tally Room
names can't come back in.

**How to vote.** Each district page has a "How to vote" section until election day, built from `voting` in
`election.json`. A field left `null` isn't shown, so fill each in as the VEC publishes it:

- `voting_centres_url` and `how_to_vote_cards_url`: the VEC's pages, with `{slug}` standing for the district
  (e.g. `.../how-to-vote-cards/{slug}-district` becomes `.../albert-park-district`). Registered cards are
  due from about 16 November.
- `assembly_instructions` and `council_instructions`: copy the VEC's own words from `ballot_guide_url`,
  never a paraphrase or an older guide (the upper house rules changed in 2026).
- `checked`: the date you last checked all of it against the VEC. A test fails if there are instructions
  without it.

**Election night and the count.** Results mode is switched by `results.status` in `election.json`:
`"upcoming"` (until polls close), `"counting"`, then `"final"`. While it's `"counting"`, district pages lead with
the 2026 count (who is elected or ahead after preferences, the final two, first preferences with the swing since
the last contest) and the overview shows seats won and ahead against the majority. Nobody is ever shown as ahead
on first preferences alone. Swing compares with each district's most recent contest, by-elections included.

1. **Before 6 pm on 28 November:** open one district's results page on the VEC site and check its address
   matches `results.district_url` (`{slug}` is the district, e.g. `albert-park`). Fix it if the VEC has moved
   things, then check what's read: `npm run results:vic -- --district "Albert Park" --dry-run`.
2. **When polls close:** set `results.status` to `"counting"`, commit and push.
3. **Each refresh:** start the ingest (AWS console → CodeBuild → `political-tracker-ingest` → Start build).
   While counting, `npm run ingest` fetches every district from the VEC first, then publishes and starts a site
   build, so each refresh takes as long as an ingest plus a build. A district that fails keeps its last figures,
   and so does the final two in seats where the finished page drops the two-candidate count; the last fetch is
   kept between runs in `data/cache`, which the ingest saves to S3.
4. **When every seat is declared:** run `npm run results:vic` locally, set `results.status` to `"final"`, and
   commit both files. Once final, the ingest stops fetching and uses the committed `live-results.json`.

## Candidates for the next federal election

The AEC only publishes the official candidate list after nominations close. Until then:

- **Announced candidates** go in `data/candidates.csv`, one per row:
  `electorate,name,party,announced,source_url`. The electorate must match an AEC name (e.g. `Eden-Monaro`),
  `announced` is `YYYY-MM-DD`, and `source_url` is required. The import refuses rows without a source, because
  this is information about real people.
- **When the election is called,** add the AEC event to `data/elections.json` with `"status": "upcoming"`
  (and a `downloads` URL for its tally room). Then run `npm run ingest:elections`. Electorate pages switch to
  the official list automatically.
- **After the count is final,** change the status to `"final"` and re-run to load results.

Candidates who are, or were, MPs link to their own voting record. A name only matches when it's in the same
state, so a namesake elsewhere isn't linked. Other candidates link to their party's average record.


## Editing candidate profiles

With `npm run dev` running, open <http://localhost:3000/admin/candidates> to edit a candidate's summary, sources, campaign website and photo. The editor only works through localhost in development, and returns "not found" on the live site.

Saves go to `data/vic/candidates.json` and `public/candidates/`, and update your local database straight away. Commit and push to publish: new photo files deploy with the push, but profile changes appear on the live site after the next nightly ingest (or start `political-tracker-ingest` in CodeBuild by hand).

A summary needs at least one source, and a photo needs a record of the candidate's permission. Keep candidate photos in `public/candidates/`, because the deploy build deletes anything in `public/photos/` that isn't in S3.

## Search and sharing

Every public page sets its title, description, canonical address and share preview with `pageMeta()` (`src/lib/seo.ts`), from the same records the page shows. `src/app/sitemap.ts` lists the preferred address of each useful record, rebuilt from the database at every deployment; `www` redirects to the bare domain in CloudFront (`infra/lib/site-stack.ts`).

Filtered and sorted views point their canonical at the unfiltered page, and open-ended searches (`/?q=`, `/divisions?q=`) are `noindex`. Donors appear in the sitemap only above $100,000 all-time, so private individuals who gave small amounts aren't pushed into search results; their pages still exist.

After a deployment, run `npm run check:seo`. It fetches one page per template and fails on a shared title, a wrong canonical, a missing record answering 200, a sitemap URL that redirects, or a `www` link that doesn't redirect with its path and query. Give it a URL to check a local server: `npm run check:seo -- http://localhost:3000`.

Vote results come from `divisionOutcome()` (`src/lib/division-outcome.ts`), which reads the question recorded in the chamber, because Aye winning doesn't always mean a bill passed. If the question can't be read, it reports only which side had the majority. Substantive corrections are logged in `data/corrections.json` and listed on the About page.

## Data sources and licence

- Voting data: [They Vote For You](https://theyvoteforyou.org.au) (OpenAustralia Foundation), built from
  the Parliament of Australia's Hansard. Credit them wherever the data is shown.
- Registers of interests: [Peculiar Interests](https://anucybernetics.github.io/peculiar-interests/)
  (ANU Cybernetic Studio), CC BY 4.0, extracted from the official House PDFs and Senate register.
  Statements transcribed from handwritten scans are flagged as unverified in the UI until a person has
  checked them.
- Election results and candidates: [Australian Electoral Commission](https://results.aec.gov.au/).
- Donations: [AEC Transparency Register](https://transparency.aec.gov.au/). This includes candidate
  election returns since 2022 (by-elections too), MPs' own annual returns, and party-branch receipts for the
  latest three financial years. Donor names appear exactly as the AEC publishes them.
- Parliamentary expenses: [Independent Parliamentary Expenses Authority](https://www.ipea.gov.au/reporting/expenditure),
  from its quarterly [expenditure data on data.gov.au](https://data.gov.au/data/organization/ipea), CC BY 4.0.
  Quarters from July 2022 (the current file layout) are loaded, summed by office, category and subcategory.
  Staff salaries aren't part of the data. Offices are matched to members by name and electorate or state.
- Postcodes and electorates: Australian Bureau of Statistics, ASGS Edition 3 and Census 2021 Mesh Block
  counts, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Roadmap

1. **Senate elections.** Add Senate results and candidate tickets by state.
2. **Party-line view.** For each division, show who crossed the floor.
3. **Interest–vote links.** Flag votes on policies that touch a member's declared interests (e.g.
   shareholdings in an affected industry). This needs careful, transparent matching rules.
