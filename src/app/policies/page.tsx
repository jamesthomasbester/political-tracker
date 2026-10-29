import Link from "next/link";
import { listPolicies } from "@/lib/queries";
import { capitalise } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PoliciesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const policies = listPolicies(q?.trim() || undefined);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">Policies</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          A policy groups related parliamentary votes on one issue, so you can see where members stand without
          reading every division. Policies are written and maintained by They Vote For You volunteers.
        </p>
      </header>

      <form action="/policies" className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search policies, e.g. climate, housing, gambling"
          className="flex-1 rounded-md border border-line bg-surface px-3 py-2"
        />
        <button className="rounded-md bg-accent px-4 py-2 font-medium text-surface">Search</button>
      </form>

      <ul className="grid gap-3 md:grid-cols-2">
        {policies.map((p) => (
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
      {policies.length === 0 && <p className="text-ink-2">No policies match.</p>}
    </div>
  );
}
