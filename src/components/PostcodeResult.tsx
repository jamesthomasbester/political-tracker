import Link from "next/link";
import { listSenators, lookupPostcode, lookupSuburb, type PostcodeMatch, type Person, type Suburb } from "@/lib/queries";
import { PartyBadge, partyColor } from "./viz";
import { listStateElections, resultsStatus, statePostcodeDistricts, stateSuburbDistricts } from "@/lib/state";
import { participation, residentShare, slugify } from "@/lib/format";

const AEC_FINDER = "https://electorate.aec.gov.au/";

/** Your member(s) of the House and your state's senators, for one postcode. */
export function PostcodeResult({ postcode }: { postcode: string }) {
  const matches = lookupPostcode(postcode);

  if (matches.length === 0) {
    return (
      <section className="border-t border-ink/80 pt-5">
        <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">We couldn&apos;t find postcode {postcode}</h2>
        <p className="mt-2 text-ink-2">
          It may be a PO box or business postcode, which don&apos;t cover a residential area. Try the postcode where
          you live, or use the <a className="link" href={AEC_FINDER}>AEC electorate finder</a>.
        </p>
      </section>
    );
  }

  return (
    <AreaResult
      name={`Postcode ${postcode}`}
      matches={matches}
      stateDistricts={(jurisdiction) => statePostcodeDistricts(jurisdiction, postcode)}
      footnote="Postcode boundaries are approximated from ABS 2021 postal areas and matched to electorate boundaries used at the 2025 federal election, weighted by 2021 Census population."
    />
  );
}

/** The same, for one suburb or locality. */
export function SuburbResult({ suburb }: { suburb: Suburb }) {
  return (
    <AreaResult
      name={`${suburb.suburb}, ${suburb.state}`}
      matches={lookupSuburb(suburb.locality)}
      stateDistricts={(jurisdiction) => stateSuburbDistricts(jurisdiction, suburb.locality)}
      footnote="Suburb boundaries are the ABS 2021 suburbs and localities, matched to electorate boundaries used at the 2025 federal election and weighted by 2021 Census population."
    />
  );
}

function AreaResult({
  name,
  matches,
  stateDistricts,
  footnote,
}: {
  name: string;
  matches: PostcodeMatch[];
  stateDistricts: (jurisdiction: string) => { district: string; share: number }[];
  footnote: string;
}) {
  const split = matches.length > 1;
  const states = [...new Set(matches.map((m) => m.state))];

  return (
    <div className="space-y-6">
      <section className="border-t border-ink/80 pt-5">
        <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">
          {split
            ? `${name} is split across ${matches.length} electorates`
            : `${name} is in the electorate of ${matches[0].electorate}`}
        </h2>
        {split && (
          <p className="mt-1 text-sm text-ink-2">
            Which one you&apos;re in depends on your street address. Each bar shows the share of residents living in
            each electorate. To confirm yours, use the <a className="link" href={AEC_FINDER}>AEC electorate finder</a>.
          </p>
        )}

        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {matches.map((m) => (
            <li key={m.electorate} className="rounded-lg border border-line p-4">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/electorates/${encodeURIComponent(m.electorate)}`} className="text-sm link">
                  {m.electorate}, {m.state}
                </Link>
                {split && <span className="text-sm text-ink-2 tabular">{residentShare(m.share)} of residents</span>}
              </div>
              {split && (
                <div className="mt-1.5 h-1.5 rounded-full bg-grid" aria-hidden>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(m.share * 100, 1.5)}%`, background: "var(--bar)" }}
                  />
                </div>
              )}
              {m.member ? <MemberSummary person={m.member} /> : (
                <p className="mt-3 text-sm text-ink-2">No current member found for this electorate.</p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <StateElections area={name} stateDistricts={stateDistricts} />

      {states.map((state) => (
        <Senators key={state} state={state} />
      ))}

      <p className="text-xs text-muted">{footnote}</p>
    </div>
  );
}

function MemberSummary({ person }: { person: Person }) {
  const pct = participation(person.votes_attended, person.votes_possible);
  return (
    <div className="mt-3">
      <Link href={`/members/${person.id}`} className="text-lg font-semibold hover:underline">
        {`${person.first_name} ${person.last_name}`}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <PartyBadge name={person.party} full />
        {pct !== null && <span className="text-xs text-ink-2 tabular">{pct.toFixed(0)}% recorded-vote participation</span>}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link href={`/members/${person.id}`} className="link">
          Voting record →
        </Link>
        <Link href={`/members/${person.id}/interests`} className="link">
          Interests →
        </Link>
        <Link href={`/electorates/${encodeURIComponent(person.electorate)}`} className="link">
          Candidates →
        </Link>
      </div>
    </div>
  );
}

function Senators({ state }: { state: string }) {
  const senators = listSenators(state);
  if (senators.length === 0) return null;
  return (
    <section className="border-t border-ink/80 pt-5">
      <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">Your senators for {state}</h2>
      <p className="mt-1 text-sm text-ink-2">
        {state === "ACT" || state === "NT"
          ? "Territories elect two senators each."
          : "Each state elects 12 senators, who all represent the whole state."}
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {senators.map((s) => (
          <li key={s.id}>
            <Link
              href={`/members/${s.id}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 hover:border-accent"
              style={{ borderLeft: `4px solid ${partyColor(s.party)}` }}
            >
              <span className="font-medium">
                {`${s.first_name} ${s.last_name}`}
              </span>
              <PartyBadge name={s.party} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Upcoming state elections covering this area, with its district(s). */
function StateElections({
  area,
  stateDistricts,
}: {
  area: string;
  stateDistricts: (jurisdiction: string) => { district: string; share: number }[];
}) {
  const today = new Date().toISOString().slice(0, 10);
  const items = listStateElections()
    .filter((e) => e.date >= today || resultsStatus(e) === "counting")
    .map((e) => ({ e, districts: stateDistricts(e.jurisdiction) }))
    .filter((x) => x.districts.length > 0);
  if (items.length === 0) return null;
  return (
    <>
      {items.map(({ e, districts }) => (
        <section key={e.id} className="card border-l-4 p-5" style={{ borderLeftColor: "var(--accent)" }}>
          <p className="text-xs font-semibold tracking-wider text-ink-2 uppercase">
            {resultsStatus(e) === "counting" ? "Counting" : "Upcoming"} · {new Date(e.date + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long" })}
          </p>
          <h2 className="mt-1 text-xl font-semibold">{e.name}</h2>
          <p className="mt-1 text-sm text-ink-2">
            {districts.length === 1 ? "Your state district:" : `${area} is split across ${districts.length} state districts:`}
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {districts.map((d) => (
              <li key={d.district}>
                <Link href={`/elections/${e.id}/${slugify(d.district)}`} className="inline-block rounded-md border border-accent bg-accent-soft px-3 py-1.5 font-medium">
                  {d.district}
                  {" "}→
                </Link>
              </li>
            ))}
          </ul>
          {districts.length > 1 && (
            <p className="mt-3 text-sm text-ink-2">
              {districts.map((d) => `${residentShare(d.share)} of residents in ${d.district}`).join("; ")} (2021 Census). To confirm,{" "}
              <a className="link" href="https://www.vec.vic.gov.au/enrolment/check-my-enrolment">check your enrolment with the VEC</a>.
            </p>
          )}
        </section>
      ))}
    </>
  );
}
