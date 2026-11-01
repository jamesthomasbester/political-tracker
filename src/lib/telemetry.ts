/**
 * Validates what browsers send to /api/telemetry and turns it into one log line. Anyone can post
 * to that route, so nothing is logged unless it fits these rules. There's deliberately no visitor
 * or session identifier and no IP address, and query strings are dropped because they can hold
 * search terms such as a postcode.
 *
 * Lines are "key=value" rather than JSON so the CloudWatch queries in infra/ can parse them however
 * the host wraps console output.
 */
export type TelemetryEvent =
  | { kind: "view"; path: string; ref?: string }
  | { kind: "vital"; path: string; name: string; value: number; rating: string }
  | { kind: "error"; path: string; message: string };

export const MAX_TELEMETRY_BYTES = 2048;

const VITALS = new Set(["CLS", "FCP", "INP", "LCP", "TTFB"]);
const RATINGS = new Set(["good", "needs-improvement", "poor"]);
const HOST = /^[a-z0-9.-]{1,100}$/i;
const COUNTRY = /^[A-Z]{2}$/;

function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/")) return null;
  const path = raw.split(/[?#]/, 1)[0];
  return path.length <= 200 && !/[\s\p{C}]/u.test(path) ? path : null;
}

export function parseTelemetry(input: unknown): TelemetryEvent | null {
  if (typeof input !== "object" || input === null) return null;
  const e = input as Record<string, unknown>;
  const path = cleanPath(e.path);
  if (!path) return null;

  if (e.kind === "view") {
    if (e.ref === undefined) return { kind: "view", path };
    return typeof e.ref === "string" && HOST.test(e.ref) ? { kind: "view", path, ref: e.ref.toLowerCase() } : { kind: "view", path };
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
  return null;
}

/** One log line. Every value is free of whitespace, so a posted event can't forge another line. */
export function formatTelemetry(event: TelemetryEvent, country?: string | null): string {
  const where = country && COUNTRY.test(country) ? ` country=${country}` : "";
  const path = encodeURI(event.path).replace(/%25/g, "%");
  switch (event.kind) {
    case "view":
      return `TELEMETRY kind=view path=${path}${event.ref ? ` ref=${event.ref}` : ""}${where}`;
    case "vital":
      return `TELEMETRY kind=vital path=${path} name=${event.name} value=${event.value} rating=${event.rating}${where}`;
    case "error":
      return `TELEMETRY kind=error path=${path}${where} message=${encodeURIComponent(event.message)}`;
  }
}
