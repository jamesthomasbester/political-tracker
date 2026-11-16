import "server-only";
import { headers } from "next/headers";

/**
 * The candidate editor only ever runs on this machine: never in a production build, and only
 * through localhost, because `next dev` also listens on the local network. Server actions can be
 * called by a direct POST, so each one has to check this itself.
 */
export async function adminAllowed(): Promise<boolean> {
  if (process.env.NODE_ENV !== "development") return false;
  const host = (await headers()).get("host") ?? "";
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}
