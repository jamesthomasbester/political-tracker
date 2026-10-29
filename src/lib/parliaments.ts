/**
 * Federal parliamentary terms, by the date each Parliament first met. Used to
 * filter vote counts by period; a division belongs to the term whose range
 * contains its date.
 */
export const PARLIAMENTS = [
  { key: "48", label: "48th Parliament (2025–)", from: "2025-07-22", to: null },
  { key: "47", label: "47th Parliament (2022–25)", from: "2022-07-26", to: "2025-07-21" },
  { key: "46", label: "46th Parliament (2019–22)", from: "2019-07-02", to: "2022-07-25" },
  { key: "45", label: "45th Parliament (2016–19)", from: "2016-08-30", to: "2019-07-01" },
  { key: "earlier", label: "Before 2016", from: null, to: "2016-08-29" },
] as const;

export type PeriodKey = (typeof PARLIAMENTS)[number]["key"] | "all";

export function inPeriod(date: string, period: PeriodKey): boolean {
  if (period === "all") return true;
  const p = PARLIAMENTS.find((x) => x.key === period);
  if (!p) return true;
  return (!p.from || date >= p.from) && (!p.to || date <= p.to);
}
