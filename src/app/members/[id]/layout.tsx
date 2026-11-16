import { TrackOpen } from "@/components/Telemetry";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCareer, getPerson, getPhoto, personState } from "@/lib/queries";
import { formatDate, houseLabel, partyName } from "@/lib/format";
import { Avatar, Chip, Eyebrow, Kicker } from "@/components/ui";
import { partyColor } from "@/components/viz";
import { Tabs } from "@/components/Tabs";

export default async function MemberLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const person = getPerson(Number(id));
  if (!person) notFound();

  const offices: string[] = person.offices ? JSON.parse(person.offices) : [];
  // When each current role began, where the role records have it.
  const since = new Map(getCareer(person.id).offices.filter((o) => !o.end_date).map((o) => [o.role, o.start_date]));
  const state = personState(person);
  const photo = getPhoto(person.id);
  const base = `/members/${person.id}`;
  const role = person.house === "senate" ? `Senator for ${person.electorate}` : `Member for ${person.electorate}`;

  return (
    <div className="space-y-8">
      <TrackOpen type="member" label={`${person.first_name} ${person.last_name}`} />
      <header className="space-y-6">
        <Eyebrow
          parts={[
            { label: "Members", href: "/" },
            { label: houseLabel(person.house), href: person.house === "senate" ? "/?house=senate#browse" : "/#browse" },
            { label: `${person.first_name} ${person.last_name}` },
          ]}
        />
        <div className="flex flex-wrap items-start gap-5">
          <Avatar name={`${person.first_name} ${person.last_name}`} photo={photo} size={88} edge={partyColor(person.party)} />
          <div className="min-w-0 flex-1 basis-60 space-y-2">
            <Kicker>Federal Parliament · {houseLabel(person.house)}</Kicker>
            <h1 className="serif text-[2.25rem] leading-tight font-semibold sm:text-5xl">
              {`${person.first_name} ${person.last_name}`}
            </h1>
            <p className="text-lg text-ink-2">
              {[role, partyName(person.party), person.house === "representatives" ? state : null].filter(Boolean).join(" · ")}
              {person.votes_possible === null && " · Former member"}
            </p>
            {offices.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {offices.map((o) => (
                  <Chip key={o}>
                    {o}
                    {since.has(o) && <span className="font-normal text-ink-2"> · since {formatDate(since.get(o)!)}</span>}
                  </Chip>
                ))}
              </div>
            )}
            {photo && (
              <p className="text-xs text-ink-2">
                Photo:{" "}
                <a href={photo.source_url} className="link">
                  {photo.artist ?? "Wikimedia Commons"}
                </a>
                ,{" "}
                {photo.license_url ? (
                  <a href={photo.license_url} className="link">
                    {photo.license}
                  </a>
                ) : (
                  photo.license
                )}
                , via Wikimedia Commons
              </p>
            )}
          </div>
          <Link href={`/compare?a=${person.id}`} className="btn-secondary text-sm">
            Compare with another member
          </Link>
        </div>
        <Tabs
          tabs={[
            { href: base, label: "Voting record" },
            { href: `${base}/donations`, label: "Donations" },
            { href: `${base}/interests`, label: "Declared interests" },
            { href: `${base}/expenses`, label: "Expenses" },
            { href: `${base}/election`, label: "Election" },
          ]}
        />
      </header>
      {children}
    </div>
  );
}
