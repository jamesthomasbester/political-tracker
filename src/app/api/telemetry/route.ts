import { MAX_TELEMETRY_BYTES, formatTelemetry, parseTelemetry, shouldRecord } from "@/lib/telemetry";

/** Writes anonymous page views, opens, clicks, searches, page-speed readings and browser errors to the hosting logs. */
export async function POST(request: Request) {
  const text = await request.text();
  if (text.length <= MAX_TELEMETRY_BYTES && shouldRecord(request.headers)) {
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON: nothing to record.
    }
    const event = parseTelemetry(body);
    if (event) console.log(formatTelemetry(event, request.headers.get("cloudfront-viewer-country")));
  }
  return new Response(null, { status: 204 });
}
