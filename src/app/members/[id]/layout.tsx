import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson, personState } from "@/lib/queries";
import { houseLabel, partyName } from "@/lib/format";
import { Eyebrow, Chip } from "@/components/ui";
import { Tabs } from "@/components/Tabs";

export default async function MemberLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const person = getPerson(Number(id));
  if (!person) notFound();

  const offices: string[] = person.offices ? JSON.parse(person.offices) : [];
  const state = personState(person);
  const base = `/members/${person.id}`;
  const role = person.house === "senate" ? `Senator for ${person.electorate}` : `Member for ${person.electorate}`;

  return (
    <div className="space-y-8">
      <header className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Eyebrow parts={[{ label: "Members", href: "/" }, { label: houseLabel(person.house), href: person.house === "senate" ? "/?house=senate" : "/" }]} />
            <h1 className="mt-3 text-4xl font-semibold">
              {person.first_name} {person.last_name}
            </h1>
            <p className="mt-2 text-lg text-ink-2">
              {[role, partyName(person.party), person.house === "representatives" ? state : null].filter(Boolean).join(" · ")}
              {person.votes_possible === null && " · Former member"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {offices.map((o) => (
              <Chip key={o} tone="accent">{o}</Chip>
            ))}
            <Link href={`/compare?a=${person.id}`} className="rounded-md border border-line px-3 py-1 text-sm hover:border-accent">
              Compare
            </Link>
          </div>
        </div>
        <Tabs
          tabs={[
            { href: base, label: "Voting record" },
            { href: `${base}/donations`, label: "Donations" },
            { href: `${base}/interests`, label: "Declared interests" },
            { href: `${base}/election`, label: "Election" },
          ]}
        />
      </header>
      {children}
    </div>
  );
}
