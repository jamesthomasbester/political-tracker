import Link from "next/link";
import { Suspense } from "react";
import { compareVotes, comparePolicies, getDisagreements, getPerson, listMembers, type Person } from "@/lib/queries";
import { capitalise, formatDate, party, pct } from "@/lib/format";
import { DataTable, Track, TrackAxis, VotePill } from "@/components/viz";
import { Eyebrow, StatStrip } from "@/components/ui";
import { MemberPicker } from "@/components/MemberPicker";

export const dynamic = "force-dynamic";

const LIMIT = 30;

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const sp = await searchParams;
  const a = sp.a ? getPerson(Number(sp.a)) : undefined;
  const b = sp.b ? getPerson(Number(sp.b)) : undefined;

  const options = [...listMembers({ house: "representatives" }), ...listMembers({ house: "senate" })].map((m) => ({
    id: m.id,
    label: `${m.last_name}, ${m.first_name} — ${m.electorate} (${party(m.party).short}${m.house === "senate" ? ", Senate" : ""})`,
  }));

  return (
    <div className="space-y-8">
      <header>
        <Eyebrow parts={[{ label: "Members", href: "/" }, { label: "Compare" }]} />
        <h1 className="mt-3 text-4xl font-semibold">Compare members</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          Pick two members to see how often they vote together and where their policy positions differ most.
        </p>
      </header>

      <div className="card flex flex-wrap gap-4 p-4">
        <Suspense>
          <MemberPicker param="a" label="First member" options={options} value={a?.id} />
          <MemberPicker param="b" label="Second member" options={options} value={b?.id} />
        </Suspense>
      </div>

      {a && b && <Comparison a={a} b={b} />}
    </div>
  );
}

function Comparison({ a, b }: { a: Person; b: Person }) {
  const policies = comparePolicies(a.id, b.id);
  const votes = compareVotes(a.id, b.id);
  const disagreements = getDisagreements(a.id, b.id);
  const shared = votes.together + votes.apart;
  const meanGap = policies.length ? policies.reduce((s, p) => s + Math.abs(p.a! - p.b!), 0) / policies.length : null;

  const legend = (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {[
        [a, "var(--series-a)"],
        [b, "var(--series-b)"],
      ].map(([p, color]) => {
        const m = p as Person;
        return (
          <li key={m.id} className="inline-flex items-center gap-1.5">
            <span className="inline-block size-3 rounded-full" style={{ background: color as string }} aria-hidden />
            <Link href={`/members/${m.id}`} className="hover:underline">
              {m.first_name} {m.last_name}
            </Link>
            <span className="text-muted">· {party(m.party).short}</span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <StatStrip
        items={[
          {
            label: "Voted the same way",
            value: shared ? pct((votes.together / shared) * 100) : "—",
            note: shared ? `${votes.together} of ${shared} divisions they both voted in` : "No shared divisions loaded",
          },
          { label: "Policies both have voted on", value: policies.length.toString(), note: "Compared below, biggest gaps first" },
          {
            label: "Average policy gap",
            value: meanGap === null ? "—" : `${meanGap.toFixed(0)} pts`,
            note: "0 = identical positions, 100 = opposite",
          },
        ]}
      />

      <section className="card p-5">
        <h2 className="text-xl font-semibold">Biggest policy differences</h2>
        <p className="mt-1 mb-3 text-sm text-ink-2">
          Policies sorted by how far apart the two members&apos; voting records are.
        </p>
        {legend}
        <div className="mt-4 grid grid-cols-[1fr_minmax(140px,40%)] items-center gap-x-4 gap-y-1">
          <div />
          <TrackAxis />
          {policies.slice(0, LIMIT).map((p) => (
            <div key={p.policy_id} className="contents">
              <Link href={`/policies/${p.policy_id}`} className="py-1 text-sm hover:underline">
                {capitalise(p.name)}
              </Link>
              <Track
                dots={[
                  { value: p.a!, color: "var(--series-a)", tip: `${a.first_name} ${a.last_name}: ${p.a!.toFixed(0)}% agreement\n${p.name}` },
                  { value: p.b!, color: "var(--series-b)", tip: `${b.first_name} ${b.last_name}: ${p.b!.toFixed(0)}% agreement\n${p.name}` },
                ]}
              />
            </div>
          ))}
        </div>
        <DataTable summary={`All ${policies.length} shared policies as a table`}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="py-1 pr-4 font-normal">Policy</th>
                <th className="py-1 pr-4 text-right font-normal">{a.last_name}</th>
                <th className="py-1 pr-4 text-right font-normal">{b.last_name}</th>
                <th className="py-1 text-right font-normal">Gap</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {policies.map((p) => (
                <tr key={p.policy_id} className="border-b border-line">
                  <td className="py-1 pr-4">{capitalise(p.name)}</td>
                  <td className="py-1 pr-4 text-right">{p.a!.toFixed(0)}%</td>
                  <td className="py-1 pr-4 text-right">{p.b!.toFixed(0)}%</td>
                  <td className="py-1 text-right">{Math.abs(p.a! - p.b!).toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>
      </section>

      <section className="card p-5">
        <h2 className="text-xl font-semibold">Recent votes where they disagreed</h2>
        {disagreements.length === 0 ? (
          <p className="mt-3 text-sm text-ink-2">No disagreements found in the loaded divisions.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-4 font-normal">Date</th>
                  <th className="py-2 pr-4 font-normal">Division</th>
                  <th className="py-2 pr-4 font-normal">{a.last_name}</th>
                  <th className="py-2 font-normal">{b.last_name}</th>
                </tr>
              </thead>
              <tbody>
                {disagreements.map((d) => (
                  <tr key={d.id} className="border-b border-line align-top">
                    <td className="py-2 pr-4 whitespace-nowrap text-ink-2 tabular">{formatDate(d.date)}</td>
                    <td className="py-2 pr-4">
                      <Link href={`/divisions/${d.id}`} className="hover:underline">
                        {d.name}
                      </Link>
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap"><VotePill vote={d.a_vote} /></td>
                    <td className="py-2 whitespace-nowrap"><VotePill vote={d.b_vote} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
