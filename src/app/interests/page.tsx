import Link from "next/link";
import { interestCategoryCounts, recentAlterations, searchInterests } from "@/lib/queries";
import { INTEREST_CATEGORIES, categoryLabel, formatDate, holderLabel } from "@/lib/format";
import { PartyBadge } from "@/components/viz";
import { BarList, Card, Chip, Eyebrow, RowList, WithAside } from "@/components/ui";
import { INTERESTS_CREDIT } from "@/components/interests";

export const dynamic = "force-dynamic";

const LIMIT = 300;

export default async function InterestsPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string }> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const category = sp.category && INTEREST_CATEGORIES[sp.category] ? sp.category : "";
  const searching = q !== "" || category !== "";
  const hits = searching ? searchInterests({ q: q || undefined, category: category || undefined, limit: LIMIT }) : [];
  const counts = interestCategoryCounts();

  return (
    <div className="space-y-8">
      <header>
        <Eyebrow parts={[{ label: "Register of interests" }, { label: "48th Parliament" }]} />
        <h1 className="mt-3 text-4xl font-semibold">Register of interests</h1>
        <p className="mt-2 max-w-3xl text-ink-2">
          Every MP and senator must declare shareholdings, property, debts, gifts, sponsored travel and other interests
          that could conflict with their public duties. Search across all of them, for example by company name.
        </p>
      </header>

      <form action="/interests" className="card flex flex-wrap items-end gap-3 p-4">
        <label className="flex min-w-0 flex-1 basis-60 flex-col gap-1 text-sm">
          <span className="text-ink-2">Search declarations</span>
          <input
            name="q"
            defaultValue={q}
            placeholder="e.g. Qantas, Woodside, mining, football"
            className="rounded-md border border-line bg-page px-3 py-2 text-base"
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="text-ink-2">Category</span>
          <select name="category" defaultValue={category} className="w-full rounded-md border border-line bg-page px-3 py-2 text-base">
            <option value="">All categories</option>
            {Object.entries(INTEREST_CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <button className="rounded-md bg-accent px-4 py-2 font-medium text-surface">Search</button>
      </form>

      {searching ? (
        <section className="card p-5">
          <h2 className="text-xl font-semibold">
            {hits.length >= LIMIT ? `First ${LIMIT}` : hits.length} {hits.length === 1 ? "declaration" : "declarations"}
            {q && <> matching &ldquo;{q}&rdquo;</>}
            {category && <> in {categoryLabel(category)}</>}
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            {new Set(hits.map((h) => h.person_id)).size} parliamentarians. Includes items in the original statement and
            changes notified later.
          </p>
          {hits.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-4 font-normal">Parliamentarian</th>
                    <th className="hidden py-2 pr-4 font-normal sm:table-cell">Category</th>
                    <th className="py-2 font-normal">Declared</th>
                  </tr>
                </thead>
                <tbody>
                  {hits.map((h) => (
                    <tr key={`${h.kind}-${h.id}`} className="border-b border-line align-top">
                      <td className="py-2 pr-4">
                        <Link href={`/members/${h.person_id}/interests`} className="hover:underline">
                          {h.first_name} {h.last_name}
                        </Link>
                        <div className="mt-0.5"><PartyBadge name={h.party} /></div>
                      </td>
                      <td className="hidden py-2 pr-4 whitespace-nowrap text-ink-2 sm:table-cell">{categoryLabel(h.category)}</td>
                      <td className="py-2">
                        {h.summary}
                        <div className="text-xs text-muted sm:hidden">{categoryLabel(h.category)}</div>
                        <div className="text-xs text-muted">
                          {[
                            holderLabel(h.holder),
                            h.kind === "addition" && `added ${h.date ? formatDate(h.date) : ""}`,
                            h.kind === "deletion" && `removed ${h.date ? formatDate(h.date) : ""}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <WithAside
          main={
            <Card title="What parliamentarians declare" subtitle="Number of MPs and senators declaring at least one item in each category.">
              <BarList
                items={counts.map((c) => ({
                  key: c.category,
                  label: categoryLabel(c.category),
                  href: `/interests?category=${c.category}`,
                  value: c.members,
                  display: String(c.members),
                  sub: INTEREST_CATEGORIES[c.category]?.hint,
                  subRight: `${c.items.toLocaleString()} items`,
                }))}
              />
            </Card>
          }
          aside={
            <Card title={<span className="text-lg">Recently declared</span>}>
              <RowList>
                {recentAlterations(8).map((a) => (
                  <li key={a.id} className="py-4 first:pt-0">
                    <Chip tone="accent">
                      {a.date ? formatDate(a.date) : ""} · {a.kind === "deletion" ? "Removed" : categoryLabel(a.category)}
                    </Chip>
                    <Link href={`/members/${a.person_id}/interests#changes`} className="mt-2 block font-medium hover:underline">
                      {a.first_name} {a.last_name}
                    </Link>
                    <p className="mt-0.5 line-clamp-3 text-sm text-ink-2">{a.details}</p>
                  </li>
                ))}
              </RowList>
            </Card>
          }
        />
      )}

      <p className="text-xs text-muted">{INTERESTS_CREDIT}</p>
    </div>
  );
}
