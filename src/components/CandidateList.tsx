import Link from "next/link";
import { hasPartyRecord, party, partySlug } from "@/lib/format";
import { getPhoto, partyNamesInParliament } from "@/lib/queries";
import { partyColor } from "./viz";
import { Avatar, Chip } from "./ui";

export type CandidateItem = {
  key: string;
  name: string;
  party: string;
  person_id: number | null;
  sitting?: boolean;
  status?: string;
  note?: React.ReactNode;
};

/**
 * Federal candidates as equal rows, each with the most useful record available:
 * their own voting record if they are or were in Parliament, otherwise their party's.
 */
export function CandidateList({ items }: { items: CandidateItem[] }) {
  const inParliament = new Set(partyNamesInParliament().map(partySlug));
  return (
    <ul className="divide-y divide-rule">
      {items.map((c) => (
        <li key={c.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-5 sm:gap-x-5">
          <Avatar name={c.name} photo={c.person_id ? getPhoto(c.person_id) : null} size={64} edge={partyColor(c.party)} />
          <div className="min-w-0 space-y-1.5">
            <h3 className="serif text-xl font-semibold sm:text-2xl">{c.name}</h3>
            <p className="flex items-center gap-2 text-[0.9375rem]">
              <span className="h-4 w-1 rounded-sm" style={{ background: partyColor(c.party) }} aria-hidden />
              {c.party}
            </p>
            <div className="flex flex-wrap gap-2">
              {c.status && <Chip>{c.status}</Chip>}
              {c.sitting && <Chip>Sitting member</Chip>}
            </div>
            <p className="text-sm">
              {c.person_id ? (
                <Link href={`/members/${c.person_id}`} className="link">
                  Their voting record →
                </Link>
              ) : hasPartyRecord(c.party) && inParliament.has(partySlug(c.party)) ? (
                <Link href={`/parties/${partySlug(c.party)}`} className="link">
                  How {party(c.party).short} parliamentarians vote →
                </Link>
              ) : (
                <span className="text-ink-2">No federal voting record.</span>
              )}
            </p>
            {c.note && <div className="text-xs text-ink-2">{c.note}</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}
