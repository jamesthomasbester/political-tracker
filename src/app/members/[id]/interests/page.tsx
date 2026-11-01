import { ReportCorrection } from "@/components/ui";
import { clip, pageMeta } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getInterestStatement, getPerson, type Interest } from "@/lib/queries";
import { INTEREST_CATEGORIES, categoryLabel, formatDate, holderLabel, shortDate } from "@/lib/format";
import { BarList, Callout, Card, Chip, RowList, SegmentedLinks, StatStrip, WithAside } from "@/components/ui";
import { HolderTag, INTERESTS_CREDIT } from "@/components/interests";

export const dynamic = "force-dynamic";

const HOLDERS = ["self", "spouse", "dependent", "unspecified"] as const;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const person = getPerson(Number((await params).id));
  if (!person) return {};
  const name = `${person.first_name} ${person.last_name}`;
  const role = person.house === "senate" ? `Senator for ${person.electorate}` : `Member for ${person.electorate}`;
  return pageMeta({
    title: `${name}’s register of interests`,
    description: clip(`What ${name}, ${role}, has declared on the Register of Members’ Interests: the original statement and later changes, by category.`),
    path: `/members/${person.id}/interests`,
  });
}

export default async function MemberInterestsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  const view = (await searchParams).view === "holder" ? "holder" : "category";
  const person = getPerson(Number(id));
  if (!person) notFound();
  const register = getInterestStatement(person.id);

  if (!register) {
    return <Card>No register statement is available for this member yet.</Card>;
  }

  const byCategory = new Map<string, Interest[]>();
  for (const i of register.interests) byCategory.set(i.category, [...(byCategory.get(i.category) ?? []), i]);
  const categories = Object.keys(INTEREST_CATEGORIES).filter((c) => byCategory.has(c));
  const holderCounts = HOLDERS.map((h) => ({ holder: h, n: register.interests.filter((i) => i.holder === h).length })).filter(
    (h) => h.n > 0,
  );
  const additions = register.alterations.filter((a) => a.kind === "addition");
  const base = `/members/${person.id}/interests`;

  return (
    <div className="space-y-6">
      <StatStrip
        items={[
          { label: "Items in statement", value: register.interests.length.toLocaleString(), note: `As lodged, across ${categories.length} categories` },
          {
            label: "Changes notified",
            value: register.alterations.length.toLocaleString(),
            note: `${additions.length} added · ${register.alterations.length - additions.length} removed since lodged`,
          },
          {
            label: "Last updated",
            value: register.statement.last_updated ? shortDate(register.statement.last_updated) : "—",
            note: register.statement.last_updated ? formatDate(register.statement.last_updated) : "Date not recorded",
          },
        ]}
      />

      <WithAside
        main={
          <>
            <Card
              title="Statement as lodged"
              subtitle="Items in their original statement, for themselves, their spouse or partner and dependent children. Later additions and removals are listed separately below and aren't subtracted here, because removals are free text that can't be reliably matched to items; this is declaration history, not a list of current holdings. Values aren't declared."
            >
              <SegmentedLinks
                active={view}
                options={[
                  { key: "category", label: "By category", href: base },
                  { key: "holder", label: "By whose interest", href: `${base}?view=holder` },
                ]}
              />
              <div className="mt-5">
                {view === "category" ? (
                  <BarList
                    items={categories.map((c) => ({
                      key: c,
                      label: categoryLabel(c),
                      href: `#${c}`,
                      value: byCategory.get(c)!.length,
                      display: String(byCategory.get(c)!.length),
                      sub: INTEREST_CATEGORIES[c].hint,
                    }))}
                  />
                ) : (
                  <BarList
                    items={holderCounts.map((h) => ({
                      key: h.holder,
                      label: holderLabel(h.holder) ?? "Not specified",
                      value: h.n,
                      display: String(h.n),
                      sub: h.holder === "unspecified" ? "The statement doesn't say whose interest it is" : undefined,
                    }))}
                  />
                )}
              </div>
            </Card>

            {categories.map((c) => (
              <Card key={c} id={c} title={categoryLabel(c)} subtitle={INTEREST_CATEGORIES[c].hint}>
                <RowList>
                  {byCategory.get(c)!.map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                      <span>{i.summary || <span className="text-muted">(no details given)</span>}</span>
                      <HolderTag holder={i.holder} />
                    </li>
                  ))}
                </RowList>
              </Card>
            ))}

            {register.alterations.length > 0 && (
              <Card id="changes" title="All changes since lodged" subtitle="New interests must be notified within 28 days.">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted">
                      <tr className="border-b border-line">
                        <th className="py-2 pr-4 font-normal">Notified</th>
                        <th className="py-2 pr-4 font-normal">Change</th>
                        <th className="py-2 font-normal">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {register.alterations.map((a) => (
                        <tr key={a.id} className="border-b border-line align-top">
                          <td className="py-2 pr-4 whitespace-nowrap text-ink-2 tabular">{a.date ? formatDate(a.date) : "—"}</td>
                          <td className="py-2 pr-4 whitespace-nowrap">
                            {a.kind === "addition" ? "Added" : "Removed"}
                            <div className="text-xs text-muted">{categoryLabel(a.category)}</div>
                          </td>
                          <td className="py-2">
                            {a.details}
                            {holderLabel(a.holder) && <span className="text-muted"> ({holderLabel(a.holder)})</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </>
        }
        aside={
          <>
            {register.statement.unverified ? (
              <Callout tone="warn">
                <strong>Not yet verified.</strong> This member lodged a handwritten statement. It was transcribed
                automatically and hasn&apos;t been checked by a person, so some entries may be wrong.
                {register.statement.source_url && (
                  <>
                    {" "}
                    <a className="link" href={register.statement.source_url}>Check the original</a>.
                  </>
                )}
              </Callout>
            ) : null}

            <Card title={<span className="text-lg">Recently declared</span>}>
              {additions.length === 0 ? (
                <p className="text-sm text-ink-2">No changes notified since the statement was lodged.</p>
              ) : (
                <RowList>
                  {additions.slice(0, 6).map((a) => (
                    <li key={a.id} className="py-4 first:pt-0">
                      <Chip>
                        {a.date ? shortDate(a.date) : "Undated"} · {categoryLabel(a.category)}
                      </Chip>
                      <p className="mt-2 line-clamp-3 text-sm leading-snug">{a.details}</p>
                    </li>
                  ))}
                </RowList>
              )}
              {register.alterations.length > 6 && (
                <Link href="#changes" className="mt-3 inline-block text-sm link">
                  All {register.alterations.length} changes →
                </Link>
              )}
              <div className="mt-4">
                <Callout>
                  Registers record what is held, not its value, and rely on members&apos; own declarations.
                </Callout>
              </div>
            </Card>

            {register.statement.source_url && (
              <a href={register.statement.source_url} className="card block p-4 text-sm hover:border-accent">
                <span className="font-medium">Official register document →</span>
                <span className="mt-1 block text-ink-2">Summary → underlying records → original source</span>
              </a>
            )}
            <p className="text-xs text-muted">{INTERESTS_CREDIT}</p>
          </>
        }
      />
      <ReportCorrection record={`Register of interests: ${person.first_name} ${person.last_name}`} path={`/members/${person.id}/interests`} />
    </div>
  );
}
