import { pageMeta } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { compareVotes, comparePolicies, getDisagreements, getPerson, getPolicyVotes, listMembers, sharedVoteRange, type Person } from "@/lib/queries";
import { capitalise, formatDate, party, pct } from "@/lib/format";
import { DataTable, VotePill } from "@/components/viz";
import { Eyebrow } from "@/components/ui";
import { CompareChart } from "@/components/CompareChart";
import topicData from "../../../data/policy-topics.json";
import { MemberPicker } from "@/components/MemberPicker";
import { comparePolicyVotes } from "@/lib/compare";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const sp = await searchParams;
  return pageMeta({
    title: "Compare how two Australian MPs vote",
    description: "Pick any two current members of Federal Parliament and see where their recorded votes and policy positions agree and differ.",
    path: "/compare",
    noindex: !!(sp.a && sp.b),
  });
}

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
        <h1 className="mt-3 serif text-[2rem] leading-tight font-semibold sm:text-5xl">Compare members</h1>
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
  const range = sharedVoteRange(a.id, b.id);
  const disagreements = getDisagreements(a.id, b.id);
  const shared = votes.together + votes.apart;
  const meanGap = policies.length ? policies.reduce((s, p) => s + Math.abs(p.a! - p.b!), 0) / policies.length : null;
  const aName = `${a.first_name} ${a.last_name}`;
  const bName = `${b.first_name} ${b.last_name}`;
  const topics = topicData.assignments as Record<string, string>;

  // Each policy is compared only on divisions both members voted in (src/lib/compare.ts).
  const sharedPolicy = comparePolicyVotes(getPolicyVotes(a.id), getPolicyVotes(b.id));
  const comparable = policies.filter((p) => sharedPolicy.has(p.policy_id));
  const noShared = policies.filter((p) => !sharedPolicy.has(p.policy_id));

  return (
    <>
      <section aria-labelledby="together" className="border-t border-ink/80 pt-5">
        <h2 id="together" className="serif text-2xl font-semibold sm:text-[1.75rem]">How often they voted the same way</h2>
        {shared ? (
          <>
            <p className="serif mt-3 text-5xl font-semibold tabular">{pct((votes.together / shared) * 100)}</p>
            <p className="mt-1 text-ink-2">
              Same vote in <strong className="text-ink tabular">{votes.together.toLocaleString()}</strong> of{" "}
              <strong className="text-ink tabular">{shared.toLocaleString()}</strong> divisions where both voted
              {range.first && range.last ? `, ${formatDate(range.first)} to ${formatDate(range.last)}` : ""}.
            </p>
            <p className="mt-2 text-sm text-ink-2">
              Only divisions where both were present and voted are counted. Members of different chambers never share a
              division.
            </p>
          </>
        ) : (
          <p className="mt-3 text-ink-2">
            They haven&apos;t voted in the same division in the data loaded here, for example because they sit in different
            chambers or at different times.
          </p>
        )}
      </section>

      <section className="border-t border-ink/80 pt-5">
        <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">Policy scores side by side</h2>
        <p className="mt-1 mb-5 text-sm text-ink-2">
          To compare like with like, each policy is compared only on the divisions both members voted in. The chart shows
          each member&apos;s share of those shared votes that went the way the policy does, with the number of shared
          divisions. {comparable.length} of the {policies.length} policies both have a record on have at least one shared
          division
          {noShared.length > 0 && `; the other ${noShared.length} can't be compared because they never voted in the same division on them`}
          . They Vote For You&apos;s own all-years scores, which can cover different periods for each member, are in the table
          below.
        </p>
        {comparable.length ? (
          <CompareChart
            aName={aName}
            bName={bName}
            rows={comparable.map((p) => {
              const c = sharedPolicy.get(p.policy_id)!;
              return {
                policy_id: p.policy_id,
                name: p.name,
                topic: topics[String(p.policy_id)] ?? null,
                a: (c.aInLine / c.shared) * 100,
                b: (c.bInLine / c.shared) * 100,
                shared: c.shared,
                aInLine: c.aInLine,
                bInLine: c.bInLine,
              };
            })}
          />
        ) : (
          <p className="text-ink-2">
            Not enough data: these members never voted in the same division on any policy, so their policy records can&apos;t be
            compared directly.
          </p>
        )}
        <DataTable summary={`All ${policies.length} shared policies as a table`}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="py-1.5 pr-4 font-normal">Policy</th>
                <th className="py-1.5 pr-4 text-right font-normal">Shared divisions</th>
                <th className="py-1.5 pr-4 text-right font-normal">{a.last_name} in line</th>
                <th className="py-1.5 pr-4 text-right font-normal">{b.last_name} in line</th>
                <th className="py-1.5 pr-4 text-right font-normal">{a.last_name} TVFY score (all years)</th>
                <th className="py-1.5 text-right font-normal">{b.last_name} TVFY score (all years)</th>
              </tr>
            </thead>
            <tbody>
              {policies.map((p) => (
                <tr key={p.policy_id} className="border-b border-line">
                  <td className="py-1.5 pr-4">{capitalise(p.name)}</td>
                  <td className="py-1.5 pr-4 text-right">{sharedPolicy.get(p.policy_id)?.shared ?? "none"}</td>
                  <td className="py-1.5 pr-4 text-right">{sharedPolicy.get(p.policy_id)?.aInLine ?? "—"}</td>
                  <td className="py-1.5 pr-4 text-right">{sharedPolicy.get(p.policy_id)?.bInLine ?? "—"}</td>
                  <td className="py-1.5 pr-4 text-right">{p.a!.toFixed(0)}%</td>
                  <td className="py-1.5 text-right">{p.b!.toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>
        {meanGap !== null && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-ink-2 hover:text-ink">Average difference in They Vote For You scores</summary>
            <p className="mt-2 text-ink-2">
              Across the {policies.length} policies both have scores for, their scores differ by an average of{" "}
              <span className="tabular">{meanGap.toFixed(0)}</span> percentage points. This depends on which policies happen to have
              records for both members, so it isn&apos;t a measure of overall political distance.
            </p>
          </details>
        )}
      </section>

      <section className="border-t border-ink/80 pt-5">
        <h2 className="serif text-2xl font-semibold sm:text-[1.75rem]">Recent votes where they disagreed</h2>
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
