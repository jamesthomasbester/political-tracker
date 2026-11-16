import type { MetadataRoute } from "next";
import { getDb, hasTable } from "@/lib/db";
import { rankingsLoaded, donorSlug } from "@/lib/donation-rankings";
import { hasPartyRecord, partySlug, slugify } from "@/lib/format";
import { listPolicies, partyNamesInParliament } from "@/lib/queries";
import { SITE_URL } from "@/lib/seo";
import { listStateElections, stateDistricts } from "@/lib/state";

/**
 * Only donors above this all-time total are advertised to search engines. Everyone else's page still
 * exists, but most small donors are private individuals, who shouldn't be pushed into search results.
 */
const DONOR_SITEMAP_MINIMUM = 100_000;

const HUBS = ["/", "/elections", "/compare", "/policies", "/policies?all=1", "/interests", "/donations", "/divisions", "/divisions?house=senate", "/statistics", "/about"];

/**
 * The preferred address of every useful record, built from the database at each nightly deployment.
 * No lastmod: the database doesn't record when each record's content last changed, and a build date
 * would be false.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const db = getDb();
  const ids = (sql: string) => (db.prepare(sql).all() as { id: number }[]).map((r) => r.id);
  const values = (sql: string) => (db.prepare(sql).all() as { value: string }[]).map((r) => r.value);

  const paths = [
    ...HUBS,
    ...ids("SELECT id FROM people").map((id) => `/members/${id}`),
    ...ids("SELECT id FROM people WHERE votes_possible IS NOT NULL").map((id) => `/members/${id}/donations`),
    ...ids("SELECT DISTINCT person_id AS id FROM interest_statements").map((id) => `/members/${id}/interests`),
    ...(hasTable("expense_claimants")
      ? ids("SELECT DISTINCT person_id AS id FROM expense_claimants WHERE person_id IS NOT NULL AND role = 'Parliamentarian'").map((id) => `/members/${id}/expenses`)
      : []),
    ...ids("SELECT DISTINCT c.person_id AS id FROM election_candidates c JOIN elections e ON e.id = c.election_id WHERE c.person_id IS NOT NULL AND e.status = 'final'").map((id) => `/members/${id}/election`),
    ...values("SELECT DISTINCT electorate AS value FROM postcode_electorates").map((name) => `/electorates/${encodeURIComponent(name)}`),
    ...listStateElections().flatMap((e) => [`/elections/${e.id}`, ...stateDistricts(e.jurisdiction).map((d) => `/elections/${e.id}/${slugify(d.district)}`)]),
    ...listPolicies().map((p) => `/policies/${p.id}`),
    ...[...new Set(partyNamesInParliament().filter(hasPartyRecord).map(partySlug))].map((slug) => `/parties/${slug}`),
    ...ids("SELECT id FROM divisions d WHERE EXISTS (SELECT 1 FROM votes v WHERE v.division_id = d.id) ORDER BY date DESC, number DESC").map((id) => `/divisions/${id}`),
    ...(rankingsLoaded()
      ? [
          ...values(`SELECT donor_key AS value FROM annual_donations GROUP BY donor_key HAVING SUM(value) >= ${DONOR_SITEMAP_MINIMUM}`).map((key) => `/donations/donors/${encodeURIComponent(donorSlug(key))}`),
          ...values("SELECT DISTINCT recipient AS value FROM annual_donations").map((name) => `/donations/recipients/${encodeURIComponent(name)}`),
        ]
      : []),
  ];
  return paths.map((path) => ({ url: `${SITE_URL}${path}` }));
}
