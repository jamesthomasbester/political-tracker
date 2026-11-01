import { isOpenEndedSearch, pageMeta } from "@/lib/seo";
import { TrackSearch } from "@/components/Telemetry";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { interestCategoryCounts, recentAlterations } from "@/lib/queries";
import { searchInterestsPage, type InterestKind } from "@/lib/interests-search";
import { INTEREST_CATEGORIES, categoryLabel, formatDate, holderLabel } from "@/lib/format";
import { PartyBadge } from "@/components/viz";
import { BarList, Card, Kicker, PageHeader, RowList, WithAside } from "@/components/ui";
import { INTERESTS_CREDIT } from "@/components/interests";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const KINDS: Record<InterestKind, string> = {
  all: "Everything",
  statement: "Statement items",
  changes: "Changes notified later",
};

type Search = { q?: string; category?: string; kind?: string; page?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  return pageMeta({
    title: "Register of interests: search what MPs declare",
    description: "Search what Australian federal MPs and senators have declared on their registers of interests: shareholdings, property, gifts, travel and more.",
    path: "/interests",
    noindex: isOpenEndedSearch(sp.q),
  });
}

export default async function InterestsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const category = sp.category && INTEREST_CATEGORIES[sp.category] ? sp.category : "";
  const kind = (sp.kind && sp.kind in KINDS ? sp.kind : "all") as InterestKind;
  const searching = q !== "" || category !== "" || kind !== "all";
  const result = searching ? searchInterestsPage(getDb(), { q, category, kind, page: Number(sp.page) || 1, pageSize: PAGE_SIZE }) : null;
  const counts = interestCategoryCounts();

  // Every link keeps the current filters, so paging and returning from a profile preserve them.
  const href = (next: Partial<Search>) => {
    const params = new URLSearchParams(
      Object.entries({ q, category, kind: kind === "all" ? "" : kind, ...next }).filter(([, v]) => v) as [string, string][],
    );
    return `/interests${params.size ? `?${params}` : ""}`;
  };

  return (
    <div className="space-y-10">
      {q && result?.page === 1 && <TrackSearch area="interests" term={q} results={result.total} />}
      <PageHeader
        crumbs={[{ label: "Interests" }]}
        kicker="Federal Parliament · 48th Parliament"
        title="Register of interests"
        lede="MPs and senators must declare shareholdings, property, debts, gifts, sponsored travel and other interests that could conflict with their public duties. Search every declaration, for example by company name."
      />

      <form action="/interests" className="card grid gap-3 p-5 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-end">
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="font-semibold">Search declarations or members</span>
          <input name="q" defaultValue={q} placeholder="e.g. Qantas, Woodside, a member's name" className="field text-base" />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="font-semibold">Category</span>
          <select name="category" defaultValue={category} className="field text-base">
            <option value="">All categories</option>
            {Object.entries(INTEREST_CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="font-semibold">Show</span>
          <select name="kind" defaultValue={kind} className="field text-base">
            {Object.entries(KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button className="btn-primary">Search</button>
      </form>

      {result ? (
        <section aria-labelledby="results" className="space-y-4">
          <div className="border-t border-ink/80 pt-5">
            <h2 id="results" className="serif text-3xl font-semibold">
              {result.total === 0 ? "No declarations match" : `${result.total.toLocaleString()} ${result.total === 1 ? "declaration" : "declarations"}`}
            </h2>
            <p className="mt-1 text-ink-2" aria-live="polite">
              {result.total === 0 ? (
                <>
                  Nothing matches{q && <> &ldquo;{q}&rdquo;</>}
                  {category && <> in {categoryLabel(category)}</>}. Try a shorter word, another category, or{" "}
                  <Link href="/interests" className="link">
                    clear the filters
                  </Link>
                  .
                </>
              ) : (
                <>
                  Showing {result.from}–{result.to} of {result.total.toLocaleString()} from {result.people} parliamentarians
                  {q && <> matching &ldquo;{q}&rdquo;</>}
                  {category && <> in {categoryLabel(category)}</>}
                  {kind !== "all" && <> · {KINDS[kind].toLowerCase()}</>}.
                </>
              )}
            </p>
          </div>

          {result.rows.length > 0 && (
            <ul className="divide-y divide-rule border-y border-rule">
              {result.rows.map((h) => (
                <li key={`${h.kind}-${h.id}`} className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[14rem_minmax(0,1fr)_11rem]">
                  <div>
                    <Link href={`/members/${h.person_id}/interests`} className="link font-semibold">
                      {`${h.first_name} ${h.last_name}`}
                    </Link>
                    <div className="mt-0.5 text-sm">
                      <PartyBadge name={h.party} />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p>{h.summary || <span className="text-ink-2">(no details given)</span>}</p>
                    <p className="mt-0.5 text-sm text-ink-2">
                      {[categoryLabel(h.category), holderLabel(h.holder) && `Held by: ${holderLabel(h.holder)}`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <dl className="text-sm text-ink-2 md:text-right">
                    <dt className="sr-only">Record</dt>
                    <dd>
                      {h.kind === "statement"
                        ? `Statement item${h.last_updated ? `, updated ${formatDate(h.last_updated)}` : ""}`
                        : `${h.kind === "addition" ? "Added" : "Removed"}${h.date ? ` ${formatDate(h.date)}` : ""}`}
                    </dd>
                    {h.source_url && (
                      <dd>
                        <a href={h.source_url} className="link">
                          Official register
                        </a>
                      </dd>
                    )}
                  </dl>
                </li>
              ))}
            </ul>
          )}

          {result.pages > 1 && (
            <nav aria-label="Results pages" className="flex flex-wrap items-center justify-between gap-3">
              {result.page > 1 ? (
                <Link href={href({ page: String(result.page - 1) })} className="btn-secondary text-sm" rel="prev">
                  ← Previous {PAGE_SIZE}
                </Link>
              ) : (
                <span />
              )}
              <span className="text-sm text-ink-2 tabular">
                Page {result.page} of {result.pages}
              </span>
              {result.page < result.pages ? (
                <Link href={href({ page: String(result.page + 1) })} className="btn-secondary text-sm" rel="next">
                  Next {Math.min(PAGE_SIZE, result.total - result.to)} →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </section>
      ) : (
        <WithAside
          main={
            <Card
              title="What parliamentarians declare"
              subtitle="How many MPs and senators declared at least one item in each category this parliament, in their statement or a later addition. Item counts include both and don't subtract removals. These are counts of declarations, not their value."
            >
              <BarList
                items={counts.map((c) => ({
                  key: c.category,
                  label: categoryLabel(c.category),
                  href: href({ category: c.category }),
                  value: c.members,
                  display: `${c.members} members`,
                  sub: INTEREST_CATEGORIES[c.category]?.hint,
                  subRight: `${c.items.toLocaleString()} items`,
                }))}
              />
            </Card>
          }
          aside={
            <section aria-labelledby="recent">
              <Kicker>Latest</Kicker>
              <h2 id="recent" className="serif mt-1 text-2xl font-semibold">
                Recently declared
              </h2>
              <RowList>
                {recentAlterations(8).map((a) => (
                  <li key={a.id} className="py-3">
                    <p className="text-xs font-semibold tracking-wider text-ink-2 uppercase tabular">
                      {a.date ? formatDate(a.date) : "Undated"} · {a.kind === "deletion" ? "Removed" : categoryLabel(a.category)}
                    </p>
                    <Link href={`/members/${a.person_id}/interests#changes`} className="link mt-1 block font-semibold">
                      {`${a.first_name} ${a.last_name}`}
                    </Link>
                    <p className="mt-0.5 line-clamp-3 text-sm text-ink-2">{a.details}</p>
                  </li>
                ))}
              </RowList>
            </section>
          }
        />
      )}

      <p className="text-xs text-ink-2">{INTERESTS_CREDIT}</p>
    </div>
  );
}
