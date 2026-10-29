import { nameKey } from "./format";

/**
 * What the candidate list says about a sitting member. Absence from a list of
 * announced candidates (which may be incomplete) is not the same as absence from
 * the official nominations, and neither establishes retirement; only a source
 * that says so does.
 */
export type IncumbentStatus =
  | { status: "vacant" }
  | { status: "listed" }
  | { status: "not-announced" } // announced list only: may be incomplete
  | { status: "not-nominated" } // official list published and they aren't on it
  | { status: "no-list" };

export function incumbentStatus(sitting: string | null, candidates: { name: string; status: string }[]): IncumbentStatus {
  if (!sitting) return { status: "vacant" };
  if (candidates.length === 0) return { status: "no-list" };
  if (candidates.some((c) => nameKey(c.name) === nameKey(sitting))) return { status: "listed" };
  return candidates.some((c) => c.status === "nominated") ? { status: "not-nominated" } : { status: "not-announced" };
}

/** Most recent contest per district: a later by-election replaces the general election for that district only. */
export function latestByDistrict<T extends { district: string; date: string }>(contests: T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const c of [...contests].sort((a, b) => a.date.localeCompare(b.date))) out.set(c.district, c);
  return out;
}
