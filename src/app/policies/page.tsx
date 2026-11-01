import { isOpenEndedSearch, pageMeta } from "@/lib/seo";
import { TrackSearch } from "@/components/Telemetry";
import Link from "next/link";
import { listPolicies } from "@/lib/queries";
import { capitalise } from "@/lib/format";

export const dynamic = "force-dynamic";

/** Shown before "Show all": the full list is over a hundred cards, a very long scroll on a phone. */
const FIRST = 24;

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ q?: string; all?: string }> }) {
  const sp = await searchParams;
  return pageMeta({
    title: sp.all ? "All policies: how Australian MPs vote" : "Policies: how Australian MPs vote",
    description: "Related parliamentary votes grouped by issue, so you can see where members of Federal Parliament stand on climate, housing, gambling and more.",
    path: sp.all && !sp.q?.trim() ? "/policies?all=1" : "/policies",
    noindex: isOpenEndedSearch(sp.q),
  });
}

export default async function PoliciesPage({ searchParams }: { searchParams: Promise<{ q?: string; all?: string }> }) {
  const { q, all } = await searchParams;
  const policies = listPolicies(q?.trim() || undefined);
  const shown = all || q?.trim() ? policies : policies.slice(0, FIRST);

  return (
    <div className="space-y-6">
      {q?.trim() && <TrackSearch area="policies" term={q.trim()} results={policies.length} />}
      <header>
        <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">Policies</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          A policy groups related parliamentary votes on one issue, so you can see where members stand without reading every division.
          Policies are written and maintained by They Vote For You volunteers.
        </p>
      </header>

      <form action="/policies" className="flex gap-2">
        <label htmlFor="policy-q" className="sr-only">
          Search policies
        </label>
        <input
          id="policy-q"
          name="q"
          defaultValue={q}
          placeholder="Search policies, e.g. climate, housing, gambling"
          className="field min-h-11 min-w-0 flex-1"
        />
        <button className="btn-primary min-h-11 px-4">Search</button>
      </form>

      <ul className="grid gap-3 md:grid-cols-2">
        {shown.map((p) => (
          <li key={p.id}>
            <Link href={`/policies/${p.id}`} className="card block h-full p-4 hover:border-accent">
              <div className="font-medium">{capitalise(p.name)}</div>
              <p className="mt-1 line-clamp-2 text-sm text-ink-2">{capitalise(p.description)}</p>
              <p className="mt-2 text-xs text-muted">
                {p.members} current MPs have voted on this{p.provisional ? " · provisional" : ""}
              </p>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length < policies.length && (
        <Link href="/policies?all=1" className="btn-secondary min-h-11 text-sm">
          Show all {policies.length} policies
        </Link>
      )}
      {policies.length === 0 && <p className="text-ink-2">No policies match.</p>}
    </div>
  );
}
