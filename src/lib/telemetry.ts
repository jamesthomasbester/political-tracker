/**
 * Validates what browsers send to /api/telemetry and turns it into one log line. Anyone can post
 * to that route, so nothing is logged unless it fits these rules. There's no long-lived visitor
 * identifier and no IP address. The visit ID only lasts as long as a browser tab, and searches are
 * logged without it or the country, so a search can't be tied back to a visit.
 *
 * Lines are "key=value" rather than JSON so the CloudWatch queries in infra/ can parse them however
 * the host wraps console output. Every value is free of spaces and "=", so a posted event can't
 * forge a field or another line.
 */
export type TelemetryEvent =
  | { kind: "view"; path: string; from?: string; ref?: string; sid?: string }
  | { kind: "vital"; path: string; name: string; value: number; rating: string }
  | { kind: "error"; path: string; message: string }
  | { kind: "open"; path: string; type: string; label: string; sid?: string }
  | { kind: "click"; path: string; type: string; label: string; sid?: string }
  | { kind: "search"; area: string; term: string; results?: number };

export const MAX_TELEMETRY_BYTES = 2048;

const VITALS = new Set(["CLS", "FCP", "INP", "LCP", "TTFB"]);
const RATINGS = new Set(["good", "needs-improvement", "poor"]);
const OPEN_TYPES = new Set(["member", "policy", "bill", "party", "electorate", "district", "donor"]);
const CLICK_TYPES = new Set(["campaign-website", "outbound"]);
const SEARCH_AREAS = new Set(["home", "votes", "policies", "interests", "donors"]);
const HOST = /^[a-z0-9.-]{1,100}$/i;
const COUNTRY = /^[A-Z]{2}$/;
const SESSION = /^[a-z0-9]{8,16}$/;
const AUTOMATED = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|curl|wget|python|node-fetch|axios|go-http|java\//i;

function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/")) return null;
  const path = raw.split(/[?#]/, 1)[0];
  return path.length <= 200 && !/[\s\p{C}]/u.test(path) ? path : null;
}

/** A readable name for the logs: spaces become underscores, and anything else that could break a field goes. */
function cleanLabel(raw: unknown, maxLength: number): string | null {
  if (typeof raw !== "string") return null;
  const label = raw
    .trim()
    .replace(/[^\p{L}\p{N}\s.,:;'’()&/-]/gu, " ")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, maxLength);
  return label || null;
}

/**
 * What a search is logged as. Postcodes reveal roughly where someone lives, and the home search can
 * be given a street address, so only the fact of those searches is kept.
 */
export function cleanSearchTerm(raw: unknown, area: string): string | null {
  if (typeof raw !== "string") return null;
  const term = raw.trim().toLowerCase();
  if (!term) return null;
  if (/^\d{3,4}$/.test(term)) return "postcode";
  if (/\d{5,}|@/.test(term) || (area === "home" && /\d/.test(term))) return "redacted";
  return cleanLabel(term, 60);
}

export function parseTelemetry(input: unknown): TelemetryEvent | null {
  if (typeof input !== "object" || input === null) return null;
  const e = input as Record<string, unknown>;

  if (e.kind === "search") {
    if (typeof e.area !== "string" || !SEARCH_AREAS.has(e.area)) return null;
    const term = cleanSearchTerm(e.term, e.area);
    if (!term) return null;
    const results = Number.isInteger(e.results) && (e.results as number) >= 0 ? (e.results as number) : undefined;
    return { kind: "search", area: e.area, term, ...(results !== undefined && { results }) };
  }

  const path = cleanPath(e.path);
  if (!path) return null;
  const sid = typeof e.sid === "string" && SESSION.test(e.sid) ? e.sid : undefined;

  if (e.kind === "view") {
    const from = cleanPath(e.from) ?? undefined;
    const ref = typeof e.ref === "string" && HOST.test(e.ref) ? e.ref.toLowerCase() : undefined;
    return { kind: "view", path, ...(from && { from }), ...(ref && { ref }), ...(sid && { sid }) };
  }
  if (e.kind === "vital") {
    const { name, value, rating } = e;
    if (typeof name !== "string" || !VITALS.has(name)) return null;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 600_000) return null;
    if (typeof rating !== "string" || !RATINGS.has(rating)) return null;
    return { kind: "vital", path, name, value: Math.round(value * 1000) / 1000, rating };
  }
  if (e.kind === "error") {
    if (typeof e.message !== "string" || !e.message) return null;
    return { kind: "error", path, message: e.message.slice(0, 300) };
  }
  if (e.kind === "open" || e.kind === "click") {
    const allowed = e.kind === "open" ? OPEN_TYPES : CLICK_TYPES;
    if (typeof e.type !== "string" || !allowed.has(e.type)) return null;
    const label = cleanLabel(e.label, 120);
    if (!label) return null;
    return { kind: e.kind, path, type: e.type, label, ...(sid && { sid }) };
  }
  return null;
}

/** One log line. */
export function formatTelemetry(event: TelemetryEvent, country?: string | null): string {
  if (event.kind === "search") {
    return `TELEMETRY kind=search area=${event.area} term=${event.term}${event.results !== undefined ? ` results=${event.results}` : ""}`;
  }
  const where = country && COUNTRY.test(country) ? ` country=${country}` : "";
  const encodePath = (p: string) => encodeURI(p).replace(/%25/g, "%");
  const path = encodePath(event.path);
  switch (event.kind) {
    case "view":
      return `TELEMETRY kind=view path=${path}${event.from ? ` from=${encodePath(event.from)}` : ""}${event.ref ? ` ref=${event.ref}` : ""}${event.sid ? ` sid=${event.sid}` : ""}${where}`;
    case "vital":
      return `TELEMETRY kind=vital path=${path} name=${event.name} value=${event.value} rating=${event.rating}${where}`;
    case "error":
      return `TELEMETRY kind=error path=${path}${where} message=${encodeURIComponent(event.message)}`;
    case "open":
    case "click":
      return `TELEMETRY kind=${event.kind} type=${event.type} label=${event.label} path=${path}${event.sid ? ` sid=${event.sid}` : ""}${where}`;
  }
}

/** Drops obvious bots and posts from other sites. It's a filter for honest noise, not a defence against a determined faker. */
export function shouldRecord(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const agent = headers.get("user-agent");
  return !!agent && !AUTOMATED.test(agent);
}
