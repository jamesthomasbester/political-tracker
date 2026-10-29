import type Database from "better-sqlite3";

export type InterestKind = "all" | "statement" | "changes";

export type InterestSearch = {
  q?: string;
  category?: string;
  kind?: InterestKind;
  page?: number;
  pageSize?: number;
};

export type InterestRow = {
  id: number;
  category: string | null;
  holder: string;
  summary: string;
  date: string | null;
  kind: "statement" | "addition" | "deletion";
  person_id: number;
  first_name: string;
  last_name: string;
  party: string;
  electorate: string;
  house: string;
  last_updated: string | null;
  source_url: string | null;
};

/**
 * Searches every declaration (statement items and later changes) for current
 * members. Filtering happens in SQL over the whole dataset; `total` counts every
 * match, and `rows` is one page of them.
 */
export function searchInterestsPage(db: Database.Database, opts: InterestSearch) {
  const pageSize = Math.min(Math.max(opts.pageSize ?? 50, 1), 200);
  const kind = opts.kind ?? "all";
  const params = {
    q: opts.q?.trim() ? `%${opts.q.trim()}%` : null,
    category: opts.category || null,
    statement: kind === "changes" ? 0 : 1,
    changes: kind === "statement" ? 0 : 1,
  };
  const base = `
    FROM (
      SELECT i.id, i.category, i.holder, i.summary, NULL AS date, 'statement' AS kind, s.aph_id, s.last_updated, s.source_url
      FROM interests i JOIN interest_statements s ON s.aph_id = i.aph_id
      WHERE @statement = 1
      UNION ALL
      SELECT a.id, a.category, a.holder, a.details, a.date, a.kind, s.aph_id, s.last_updated, s.source_url
      FROM interest_alterations a JOIN interest_statements s ON s.aph_id = a.aph_id
      WHERE @changes = 1
    ) x
    JOIN interest_statements st ON st.aph_id = x.aph_id
    JOIN people p ON p.id = st.person_id
    WHERE (@q IS NULL OR x.summary LIKE @q OR (p.first_name || ' ' || p.last_name) LIKE @q)
      AND (@category IS NULL OR x.category = @category)`;

  const { total, people } = db.prepare(`SELECT COUNT(*) AS total, COUNT(DISTINCT p.id) AS people ${base}`).get(params) as {
    total: number;
    people: number;
  };
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  const page = Math.min(Math.max(Math.trunc(opts.page ?? 1), 1), pages);
  const rows = db
    .prepare(
      `SELECT x.id, x.category, x.holder, x.summary, x.date, x.kind, x.last_updated, x.source_url,
              p.id AS person_id, p.first_name, p.last_name, p.party, p.electorate, p.house
       ${base}
       -- Fully determined order (person id and record kind break ties), so pages never repeat or skip rows.
       ORDER BY p.last_name, p.first_name, p.id, x.kind = 'statement' DESC, x.kind, x.date DESC, x.id
       LIMIT @limit OFFSET @offset`,
    )
    .all({ ...params, limit: pageSize, offset: (page - 1) * pageSize }) as InterestRow[];

  return { rows, total, people, page, pages, pageSize, from: total ? (page - 1) * pageSize + 1 : 0, to: (page - 1) * pageSize + rows.length };
}
