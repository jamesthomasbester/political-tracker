import type Database from "better-sqlite3";
import type { Division } from "./queries";

const MAX_TERMS = 8;

/** Treats %, _ and \ in a search as ordinary characters rather than LIKE wildcards. */
const likeTerm = (term: string) => `%${term.replace(/[\\%_]/g, "\\$&")}%`;

/**
 * Votes matching every word of a search, in any order. Written summaries are searched as well as
 * bill names, but unedited ones aren't: those are raw Hansard, full of speakers' names and other
 * bills. Votes with every word in the name come first, then the newest.
 */
export function searchDivisions(db: Database.Database, house: string, query: string, limit: number): { rows: Division[]; total: number } {
  const terms = query.trim().split(/\s+/).filter(Boolean).slice(0, MAX_TERMS);
  if (terms.length === 0) return { rows: [], total: 0 };

  const params: Record<string, string | number> = { house, limit };
  terms.forEach((term, i) => (params[`t${i}`] = likeTerm(term)));
  const inName = terms.map((_, i) => `d.name LIKE @t${i} ESCAPE '\\'`);
  const matches = terms.map((_, i) => `(${inName[i]} OR (d.edited = 1 AND d.summary LIKE @t${i} ESCAPE '\\'))`);
  const from = `FROM divisions d
    WHERE d.house = @house AND ${matches.join(" AND ")}
      AND EXISTS (SELECT 1 FROM votes v WHERE v.division_id = d.id)`;

  const { limit: _limit, ...countParams } = params;
  const { total } = db.prepare(`SELECT COUNT(*) AS total ${from}`).get(countParams) as { total: number };
  const rows = limit > 0 ? (db.prepare(`SELECT d.* ${from} ORDER BY (${inName.join(" AND ")}) DESC, d.date DESC, d.number DESC LIMIT @limit`).all(params) as Division[]) : [];
  return { rows, total };
}
