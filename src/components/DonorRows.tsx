import { money } from "@/lib/format";

export type DonorRow = { key: string; name: React.ReactNode; value: number; note?: string; muted?: boolean };

/**
 * Ranked donors: name (wraps freely), amount and share in aligned columns, and a
 * bar whose length is the amount on one scale (the largest row).
 */
export function DonorRows({ rows, total, shareLabel = "of total", label = "Donor" }: { rows: DonorRow[]; total: number; shareLabel?: string; label?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_4.5rem] gap-x-4 border-b border-line pb-2 text-xs font-semibold text-ink-2" aria-hidden>
        <span>{label}</span>
        <span className="text-right">Amount</span>
        <span className="text-right">Share</span>
      </div>
      <ol className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto_4.5rem] gap-x-4 gap-y-1.5 py-2.5">
            <span className={r.muted ? "text-ink-2" : "font-medium"}>
              {r.name}
              {r.note && <span className="block text-xs font-normal text-ink-2">{r.note}</span>}
            </span>
            <span className="text-right font-semibold tabular">{money(r.value)}</span>
            <span className="text-right text-sm text-ink-2 tabular">
              {total ? `${((r.value / total) * 100).toFixed(1)}%` : "—"}
              <span className="sr-only"> {shareLabel}</span>
            </span>
            <span className="col-span-3 h-1.5 rounded-r bg-transparent" aria-hidden>
              <span
                className="block h-full rounded-r"
                style={{ width: `${Math.max((r.value / max) * 100, 0.5)}%`, background: r.muted ? "var(--offline)" : "var(--bar)" }}
              />
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-ink-2">
        Share is {shareLabel}. Bar length shows the amount, relative to the largest row.
      </p>
    </div>
  );
}
