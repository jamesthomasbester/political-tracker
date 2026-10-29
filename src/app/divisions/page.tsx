import Link from "next/link";
import { listRecentDivisions } from "@/lib/queries";
import { formatDate, houseLabel } from "@/lib/format";
import { StackedBar } from "@/components/viz";

export const dynamic = "force-dynamic";

export default async function DivisionsPage({ searchParams }: { searchParams: Promise<{ house?: string }> }) {
  const house = (await searchParams).house === "senate" ? "senate" : "representatives";
  const divisions = listRecentDivisions(house, 100);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">Recent votes</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          A division is a formal recorded vote, where every member present is counted as Aye or No.
        </p>
        <nav className="mt-3 flex gap-4 text-sm">
          {(["representatives", "senate"] as const).map((h) => (
            <Link
              key={h}
              href={`?house=${h}`}
              className={h === house ? "font-medium" : "link"}
              aria-current={h === house ? "page" : undefined}
            >
              {houseLabel(h)}
            </Link>
          ))}
        </nav>
      </header>

      <ul className="space-y-2">
        {divisions.map((d) => {
          const aye = d.aye_votes ?? 0;
          const no = d.no_votes ?? 0;
          return (
            <li key={d.id}>
              <Link href={`/divisions/${d.id}`} className="card grid gap-3 p-4 hover:border-accent md:grid-cols-[1fr_220px] md:items-center">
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
      {divisions.length === 0 && <p className="text-ink-2">No divisions loaded yet. Run the ingest script.</p>}
    </div>
  );
}
