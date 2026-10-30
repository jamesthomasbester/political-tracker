import Link from "next/link";
import { money } from "@/lib/format";
import { RECEIPT_CATEGORIES, type ReceiptCategory } from "@/lib/donations";
import type { Income } from "@/lib/donation-rankings";
import { DataTable, StackedBar } from "./viz";

const monthName = (month: string, style: "short" | "long" = "short") =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString("en-AU", {
    month: style,
    year: style === "long" ? "numeric" : undefined,
  });

/** A clean axis maximum (1, 2, 2.5 or 5 times a power of ten) at or above `max`. */
function niceMax(max: number) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= max)!;
}

/**
 * Twelve monthly columns for a financial year (July to June), one series so no legend,
 * with polling days marked. Values are on hover and in the table view.
 */
export function MonthColumns({
  months,
  markers = [],
  caption,
}: {
  months: { month: string; value: number; gifts: number }[];
  markers?: { date: string; label: string }[];
  caption: string;
}) {
  const top = niceMax(Math.max(...months.map((m) => m.value)));
  const ticks = [top, top / 2, 0];
  const H = 200;

  return (
    <figure>
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-2">
        {/* y-axis: compact ticks; gridlines are hairlines one step off the surface */}
        <div className="relative text-right text-xs text-ink-2 tabular" style={{ height: H }} aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t / top) * 100}%` }}>
              {money(t, true)}
            </span>
          ))}
        </div>
        <div className="relative" style={{ height: H }}>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-grid" style={{ top: `${(1 - t / top) * 100}%` }} aria-hidden />
          ))}
          <ol className="absolute inset-0 grid grid-cols-12 gap-[2px]" aria-label={caption}>
            {months.map((m) => {
              const marker = markers.find((k) => k.date.startsWith(m.month));
              const day = marker ? Number(marker.date.slice(8, 10)) : 0;
              const days = new Date(Number(m.month.slice(0, 4)), Number(m.month.slice(5, 7)), 0).getDate();
              return (
                <li
                  key={m.month}
                  className="relative flex h-full items-end justify-center outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  tabIndex={0}
                  data-tip={`${monthName(m.month, "long")}\n${money(m.value)} in ${m.gifts.toLocaleString("en-AU")} ${m.gifts === 1 ? "gift" : "gifts"}`}
                >
                  <span className="sr-only">
                    {monthName(m.month, "long")}: {money(m.value)}
                  </span>
                  <span
                    className="block w-full max-w-6 rounded-t"
                    style={{
                      height: `${(m.value / top) * 100}%`,
                      minHeight: m.value > 0 ? 2 : 0,
                      background: "var(--bar)",
                    }}
                    aria-hidden
                  />
                  {marker && (
                    <span className="pointer-events-none absolute inset-y-0" style={{ left: `${(day / days) * 100}%` }} aria-hidden>
                      <span className="absolute inset-y-0 border-l-2 border-ink" />
                      <span className="absolute -top-5 -translate-x-1/2 text-xs font-semibold whitespace-nowrap">{marker.label}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <span />
        <div className="mt-1.5 grid grid-cols-12 gap-[2px] text-center text-xs text-ink-2" aria-hidden>
          {months.map((m) => (
            <span key={m.month}>{monthName(m.month)}</span>
          ))}
        </div>
      </div>
      <DataTable summary="Show as a table">
        <table className="w-full max-w-md text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line text-left text-ink-2">
              <th className="py-1 font-semibold">Month</th>
              <th className="py-1 text-right font-semibold">Amount</th>
              <th className="py-1 text-right font-semibold">Gifts</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {months.map((m) => (
              <tr key={m.month} className="border-b border-line">
                <td className="py-1">{monthName(m.month, "long")}</td>
                <td className="py-1 text-right">{money(m.value)}</td>
                <td className="py-1 text-right">{m.gifts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </figure>
  );
}

const ORDER: (ReceiptCategory | "unitemised")[] = ["donation", "public-funding", "other", "unitemised"];
const amount = (i: Income, k: (typeof ORDER)[number]) => (k === "unitemised" ? i.unitemised : i.categories[k]);

export function IncomeLegend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
      {ORDER.map((k) => (
        <li key={k} className="inline-flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm" style={{ background: RECEIPT_CATEGORIES[k].color }} aria-hidden />
          {RECEIPT_CATEGORIES[k].label}
        </li>
      ))}
    </ul>
  );
}

/** One organisation's total receipts as a stacked bar by source, with each amount written out. */
export function IncomeBar({ income, detailed = false }: { income: Income; detailed?: boolean }) {
  const segments = ORDER.map((k) => ({
    key: k,
    value: amount(income, k),
    color: RECEIPT_CATEGORIES[k].color,
    tip: `${RECEIPT_CATEGORIES[k].label}\n${money(amount(income, k))} (${income.total ? Math.round((amount(income, k) / income.total) * 100) : 0}%)`,
  }));
  return (
    <div>
      <StackedBar segments={segments} total={income.total} height={detailed ? 24 : 14} />
      {detailed && (
        <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {ORDER.map((k) => (
            <li key={k} className="flex items-baseline justify-between gap-3 border-b border-rule pb-1.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-3 shrink-0 rounded-sm" style={{ background: RECEIPT_CATEGORIES[k].color }} aria-hidden />
                {RECEIPT_CATEGORIES[k].label}
              </span>
              <span className="tabular">
                {money(amount(income, k))}
                <span className="ml-2 text-ink-2">{income.total ? `${Math.round((amount(income, k) / income.total) * 100)}%` : ""}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Party branches ranked by total receipts, each split by source. */
export function PartyIncomeList({ rows, recipientHref }: { rows: Income[]; recipientHref: (name: string) => string }) {
  return (
    <div className="space-y-4">
      <IncomeLegend />
      <ul className="divide-y divide-rule">
        {rows.map((r) => (
          <li key={r.name} className="py-3">
            <div className="mb-1.5 flex items-baseline justify-between gap-4">
              <Link href={recipientHref(r.name)} className="link font-medium">
                {r.name}
              </Link>
              <span className="shrink-0 font-semibold tabular">{money(r.total)}</span>
            </div>
            <IncomeBar income={r} />
          </li>
        ))}
      </ul>
      <DataTable summary="Show as a table">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-ink-2">
              <th className="py-1 pr-3 font-semibold">Party branch</th>
              <th className="py-1 pr-3 text-right font-semibold">Total</th>
              {ORDER.map((k) => (
                <th key={k} className="py-1 pr-3 text-right font-semibold">
                  {RECEIPT_CATEGORIES[k].label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular">
            {rows.map((r) => (
              <tr key={r.name} className="border-b border-line">
                <td className="py-1 pr-3">{r.name}</td>
                <td className="py-1 pr-3 text-right">{money(r.total)}</td>
                {ORDER.map((k) => (
                  <td key={k} className="py-1 pr-3 text-right">
                    {money(amount(r, k))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </div>
  );
}
