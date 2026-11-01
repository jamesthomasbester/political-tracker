import { TrackSearch } from "@/components/Telemetry";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { searchDivisions } from "@/lib/division-search";
import { divisionCountsByYear, listRecentDivisions } from "@/lib/queries";
import { divisionOutcome } from "@/lib/division-outcome";
import { isOpenEndedSearch, pageMeta } from "@/lib/seo";
import { formatDate, houseLabel } from "@/lib/format";
import { StackedBar } from "@/components/viz";
import { SegmentedLinks } from "@/components/ui";

export const dynamic = "force-dynamic";

const SHOWN = 100;

type House = "representatives" | "senate";

type Search = { house?: string; q?: string | string[]; page?: string };

const listHref = (house: House, page = 1) => {
  const params = new URLSearchParams();
  if (house === "senate") params.set("house", "senate");
  if (page > 1) params.set("page", String(page));
  return `/divisions${params.size ? `?${params}` : ""}`;
};

const pageNumber = (raw: string | undefined) => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 1 ? n : 1;
};

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const house: House = sp.house === "senate" ? "senate" : "representatives";
  const searching = isOpenEndedSearch(sp.q);
  const page = searching ? 1 : pageNumber(sp.page);
  const total = divisionCountsByYear(house).reduce((sum, y) => sum + y.n, 0);
  const chamber = houseLabel(house);
  return pageMeta({
    title: `Recent votes in the ${chamber}${page > 1 ? `, page ${page}` : ""}`,
    description: `Every recorded vote (division) in the ${chamber}, newest first: the question decided, the count and how each member voted.`,
    path: listHref(house, page),
    noindex: searching || (page - 1) * SHOWN >= total,
  });
}

export default async function DivisionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const house: House = sp.house === "senate" ? "senate" : "representatives";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const otherHouse: House = house === "senate" ? "representatives" : "senate";
  const hrefFor = (h: House) => `?house=${h}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  const search = q ? searchDivisions(getDb(), house, q, SHOWN) : null;
  // A bill usually goes through both chambers, so a search also says what the other one holds.
  const inOtherHouse = q ? searchDivisions(getDb(), otherHouse, q, 0).total : 0;
  const page = pageNumber(sp.page);
  const divisions = search ? search.rows : listRecentDivisions(house, SHOWN, (page - 1) * SHOWN);
  const years = divisionCountsByYear(house);
  const total = years.reduce((sum, y) => sum + y.n, 0);
  const lastPage = Math.max(Math.ceil(total / SHOWN), 1);
  // The page each year starts on, so older votes can be reached in a click.
  let newer = 0;
  const yearLinks = years.map((y) => {
    const link = { year: y.year, page: Math.floor(newer / SHOWN) + 1 };
    newer += y.n;
    return link;
  });

  return (
    <div className="space-y-6">
      {search && <TrackSearch area="votes" term={q} results={search.total} />}
      <header>
        <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">{q ? "Votes" : page > 1 ? "Earlier votes" : "Recent votes"}</h1>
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
          const outcome = divisionOutcome(d);
          return (
            <li key={d.id}>
              <Link
                href={`/divisions/${d.id}`}
                className="card grid gap-3 p-4 hover:border-accent md:grid-cols-[1fr_220px] md:items-center"
              >
                <div>
                  <div className="text-xs text-muted tabular">{formatDate(d.date)}</div>
                  <div className="font-medium">{d.name}</div>
                  <div className="mt-0.5 text-sm text-ink-2">{outcome.label}</div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs text-ink-2 tabular">
                    <span>Aye {aye}</span>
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
      {!q && divisions.length === 0 && <p className="text-ink-2">No votes on this page.</p>}
      {!q && lastPage > 1 && (
        <nav aria-label="Earlier votes" className="space-y-3 border-t border-rule pt-4">
          <p className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {page > 1 && <Link className="link" rel="prev" href={listHref(house, page - 1)}>← Newer votes</Link>}
            <span className="text-sm text-ink-2 tabular">Page {page} of {lastPage}</span>
            {page < lastPage && <Link className="link" rel="next" href={listHref(house, page + 1)}>Older votes →</Link>}
          </p>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            <span className="text-ink-2">Jump to:</span>
            {yearLinks.map((y) => (
              <Link key={y.year} className="link tabular" href={listHref(house, y.page)}>{y.year}</Link>
            ))}
          </p>
        </nav>
      )}
    </div>
  );
}
