import Link from "next/link";
import { hasPartyRecord, party, partySlug } from "@/lib/format";
import { partyNamesInParliament } from "@/lib/queries";
import { PartyBadge } from "./viz";

export type CandidateItem = {
  key: string;
  name: string;
  party: string;
  person_id: number | null;
  sitting?: boolean;
  note?: React.ReactNode;
};

/**
 * Candidates with the most useful context available for each: their own voting
 * record if they are or were in Parliament, otherwise their party's.
 */
export function CandidateList({ items }: { items: CandidateItem[] }) {
  const inParliament = new Set(partyNamesInParliament().map(partySlug));
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {items.map((c) => (
        <li key={c.key} className="rounded-lg border border-line p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">{c.name}</span>
            {c.sitting && <span className="rounded-full border border-line px-2 py-0.5 text-xs">Sitting member</span>}
          </div>
          <div className="mt-1">
            <PartyBadge name={c.party} full />
          </div>
          <div className="mt-3 text-sm">
            {c.person_id ? (
              <Link href={`/members/${c.person_id}`} className="link">
                Their own voting record →
              </Link>
            ) : hasPartyRecord(c.party) && inParliament.has(partySlug(c.party)) ? (
              <Link href={`/parties/${partySlug(c.party)}`} className="link">
                How {party(c.party).short} MPs vote →
              </Link>
            ) : (
              <span className="text-muted">
                No federal voting record. Check their own published positions.
              </span>
            )}
          </div>
          {c.note && <div className="mt-2 text-xs text-muted">{c.note}</div>}
        </li>
      ))}
    </ul>
  );
}
