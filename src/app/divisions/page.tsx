import { TrackSearch } from "@/components/Telemetry";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { searchDivisions } from "@/lib/division-search";
import { listRecentDivisions } from "@/lib/queries";
import { formatDate, houseLabel } from "@/lib/format";
import { StackedBar } from "@/components/viz";
import { SegmentedLinks } from "@/components/ui";

export const dynamic = "force-dynamic";

const SHOWN = 100;

type House = "representatives" | "senate";

export default async function DivisionsPage({ searchParams }: { searchParams: Promise<{ house?: string; q?: string | string[] }> }) {
  const sp = await searchParams;
  const house: House = sp.house === "senate" ? "senate" : "representatives";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const otherHouse: House = house === "senate" ? "representatives" : "senate";
  const hrefFor = (h: House) => `?house=${h}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  const search = q ? searchDivisions(getDb(), house, q, SHOWN) : null;
  // A bill usually goes through both chambers, so a search also says what the other one holds.
  const inOtherHouse = q ? searchDivisions(getDb(), otherHouse, q, 0).total : 0;
  const divisions = search ? search.rows : listRecentDivisions(house, SHOWN);

  return (
    <div className="space-y-6">
      {search && <TrackSearch area="votes" term={q} results={search.total} />}
      <header>
        <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">{q ? "Votes" : "Recent votes"}</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          A division is a formal recorded vote, where every member present is counted as Aye or No.
        </p>
        <nav aria-label="Chamber" className="mt-4">
          <SegmentedLinks
            active={house}
            options={(["representatives", "senate"] as const).map((h) => ({ key: h, label: houseLabel(h), href: hrefFor(h) }))}
          />
        </nav>
      </header>

      <form action="/divisions" role="search" className="flex max-w-2xl">
        <input type="hidden" name="house" value={house} />
        <label htmlFor="division-q" className="sr-only">
          Search votes by bill or topic
        </label>
        <input
          key={q}
          id="division-q"
          name="q"
          defaultValue={q}
          maxLength={100}
          placeholder="Search by bill or topic, e.g. online safety, housing"
          className="field min-h-11 min-w-0 flex-1 rounded-r-none!"
        />
        <button className="btn-primary min-h-11 rounded-l-none! px-4">Search</button>
      </form>

      {search && (
        <p className="text-ink-2" role="status">
          {search.total === 0 ? "No" : search.total > SHOWN ? `Showing the first ${SHOWN} of ${search.total}` : search.total}{" "}
          {search.total === 1 ? "vote" : "votes"} in the {houseLabel(house)} for &ldquo;{q}&rdquo;.{" "}
          {inOtherHouse > 0 && (
            <Link className="link" href={hrefFor(otherHouse)}>
              Show {search.total > 0 && "another "}
              {inOtherHouse} {inOtherHouse === 1 ? "vote" : "votes"} in the {houseLabel(otherHouse)}
            </Link>
          )}
          {inOtherHouse > 0 && " · "}
          <Link className="link" href={`?house=${house}`}>
            Clear search
          </Link>
        </p>
      )}

      <ul className="space-y-2">
        {divisions.map((d) => {
          const aye = d.aye_votes ?? 0;
          const no = d.no_votes ?? 0;
          return (
            <li key={d.id}>
              <Link
                href={`/divisions/${d.id}`}
                className="card grid gap-3 p-4 hover:border-accent md:grid-cols-[1fr_220px] md:items-center"
              >
                <div>
                  <div className="text-xs text-muted tabular">{formatDate(d.date)}</div>
                  <div className="font-medium">{d.name}</div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs text-ink-2 tabular">
                    <span>Aye {aye}</span>
                    <span>{aye > no ? "Passed" : "Not passed"}</span>
                    <span>No {no}</span>
                  </div>
                  <StackedBar
                    height={8}
                    segments={[
                      { key: "aye", value: aye, color: "var(--inline)", tip: `Aye: ${aye}` },
                      { key: "no", value: no, color: "var(--offline)", tip: `No: ${no}` },
                    ]}
                  />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      {!q && divisions.length === 0 && <p className="text-ink-2">No divisions loaded yet. Run the ingest script.</p>}
    </div>
  );
}
