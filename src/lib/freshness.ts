/**
 * Import status for one data source, from two timestamps recorded by the
 * ingest scripts: when an import was last attempted and when one last
 * succeeded. A failed refresh never counts as an update.
 */
export type Freshness =
  | { status: "never" }
  | { status: "ok"; succeeded: string }
  | { status: "failed"; succeeded: string | null; attempted: string };

export function freshness(attempted: string | undefined, succeeded: string | undefined): Freshness {
  if (!succeeded && !attempted) return { status: "never" };
  if (attempted && (!succeeded || attempted > succeeded)) return { status: "failed", succeeded: succeeded ?? null, attempted };
  return { status: "ok", succeeded: succeeded! };
}

export const SOURCES = [
  { key: "votes", success: "updated_at", label: "Votes, people and policy scores", source: "They Vote For You API" },
  { key: "service", success: "service_updated_at", label: "Terms of service and ministerial roles", source: "OpenAustralia (openaustralia-parser data)" },
  { key: "photos", success: "photos_updated_at", label: "Member photos", source: "Wikimedia Commons, via Wikidata" },
  { key: "interests", success: "interests_updated_at", label: "Registers of interests", source: "Peculiar Interests (ANU)" },
  { key: "elections", success: "elections_updated_at", label: "Federal election results and candidates", source: "AEC tally room" },
  { key: "donations", success: "donations_updated_at", label: "Donations", source: "AEC Transparency Register" },
  { key: "expenses", success: "expenses_updated_at", label: "Parliamentary work expenses", source: "IPEA, via data.gov.au" },
  { key: "vic", success: "vic_updated_at", label: "Victorian election data (from committed files)", source: "VEC, Parliament of Victoria, Tally Room" },
] as const;
