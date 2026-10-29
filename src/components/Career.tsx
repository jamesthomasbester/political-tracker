import type { OfficeTerm, ServiceTerm } from "@/lib/queries";
import { formatDate, houseLabel } from "@/lib/format";
import { Card, RowList } from "./ui";

/** How OpenAustralia records the end of a term, in plain words. */
const ENDED: Record<string, string> = {
  defeated: "Defeated at an election",
  retired: "Retired",
  resigned: "Resigned",
  died: "Died in office",
  disqualified: "Disqualified",
  declared_void: "Election declared void",
  elected_elsewhere: "Moved to another seat or chamber",
  changed_party: "Changed party and kept serving",
  term_expired: "Term ended",
};

const SHOW_ROLES = 8;
const span = (from: string, to: string | null) => `${formatDate(from)} – ${to ? formatDate(to) : "present"}`;

function RoleRow({ o }: { o: OfficeTerm }) {
  return (
    <li className="py-2.5">
      <p className="leading-snug">
        {o.role}
        {o.kind === "shadow" && !/^shadow/i.test(o.role) && <span className="text-ink-2"> (shadow ministry)</span>}
      </p>
      <p className="text-sm text-ink-2 tabular">
        {span(o.start_date, o.end_date)}
        {o.corrected ? " · date corrected, see About" : ""}
      </p>
    </li>
  );
}

export function Career({ terms, offices }: { terms: ServiceTerm[]; offices: OfficeTerm[] }) {
  if (!terms.length && !offices.length) return null;
  const current = offices.filter((o) => !o.end_date);
  const past = offices.filter((o) => o.end_date);
  // Current roles always show; earlier ones fill up to SHOW_ROLES, the rest fold away.
  const shownPast = Math.max(SHOW_ROLES - current.length, 0);
  return (
    <Card
      title="Time in Parliament"
      subtitle="Terms of service and ministerial or shadow ministerial roles, from OpenAustralia's hand-maintained records of the Parliamentary Handbook."
    >
      <div className="grid gap-8 md:grid-cols-2">
        <section aria-labelledby="terms-heading">
          <h3 id="terms-heading" className="font-semibold">
            Terms of service
          </h3>
          <RowList>
            {terms.map((t) => (
              <li key={`${t.house}-${t.start_date}`} className="py-2.5">
                <p>{houseLabel(t.house)}</p>
                <p className="text-sm text-ink-2 tabular">
                  {span(t.start_date, t.end_date)}
                  {t.reason && ` · ${ENDED[t.reason] ?? t.reason.replace(/_/g, " ")}`}
                </p>
              </li>
            ))}
          </RowList>
        </section>
        <section aria-labelledby="roles-heading">
          <h3 id="roles-heading" className="font-semibold">
            Ministerial and shadow roles
          </h3>
          {offices.length === 0 ? (
            <p className="mt-2 text-sm text-ink-2">No ministerial or shadow ministerial roles recorded.</p>
          ) : (
            <>
              <RowList>
                {[...current, ...past.slice(0, shownPast)].map((o) => (
                  <RoleRow key={`${o.kind}-${o.role}-${o.start_date}`} o={o} />
                ))}
              </RowList>
              {past.length > shownPast && (
                <details className="mt-1">
                  <summary className="link cursor-pointer text-sm">
                    {past.length - shownPast} earlier {past.length - shownPast === 1 ? "role" : "roles"}
                  </summary>
                  <RowList>
                    {past.slice(shownPast).map((o) => (
                      <RoleRow key={`${o.kind}-${o.role}-${o.start_date}`} o={o} />
                    ))}
                  </RowList>
                </details>
              )}
            </>
          )}
        </section>
      </div>
    </Card>
  );
}
