import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Used by the uptime check in infra/: proves the server can run and read the database. */
export function GET() {
  try {
    getDb().prepare("SELECT 1 FROM people LIMIT 1").get();
    return new Response("ok", { headers: { "Content-Type": "text/plain" } });
  } catch {
    return new Response("unavailable", { status: 503, headers: { "Content-Type": "text/plain" } });
  }
}
