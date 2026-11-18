import { NextResponse, type NextRequest } from "next/server";
import { slugify } from "@/lib/format";
import { canonicalElectorateName, electorateExists } from "@/lib/queries";
import { getStateElection, stateDistricts } from "@/lib/state";

/**
 * Sends hand-typed links in another case or spelling to the page's one address ("/electorates/kooyong"
 * -> "/electorates/Kooyong", "/elections/vic-2026/Albert Park" -> ".../albert-park").
 *
 * This happens here rather than with permanentRedirect() in the pages, because Next.js 16.4 sends the
 * Location header twice the first time a server renders a redirect from a page. Once the CDN cached
 * that copy, every visitor got it, and clients that merge headers read it as one broken address.
 */
export function proxy(request: NextRequest) {
  const target = canonicalPath(request.nextUrl.pathname);
  if (!target) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = target;
  return NextResponse.redirect(url, 308);
}

/** The page's own address, when the request used another spelling of it; undefined otherwise. */
function canonicalPath(pathname: string): string | undefined {
  const [, section, a, b] = pathname.split("/");
  try {
    if (section === "electorates" && a && b === undefined) {
      const name = decodeURIComponent(a);
      if (electorateExists(name)) return undefined;
      const canonical = canonicalElectorateName(name);
      return canonical ? `/electorates/${encodeURIComponent(canonical)}` : undefined;
    }
    if (section === "elections" && a && b) {
      const election = getStateElection(a);
      if (!election) return undefined;
      const districts = stateDistricts(election.jurisdiction);
      if (districts.some((d) => slugify(d.district) === b)) return undefined;
      const alias = districts.find((d) => slugify(d.district) === slugify(decodeURIComponent(b)));
      return alias ? `/elections/${election.id}/${slugify(alias.district)}` : undefined;
    }
  } catch {
    // A malformed escape ("%E0%A4%A") or a missing table: leave it to the page, which answers 404.
  }
  return undefined;
}

export const config = {
  matcher: ["/electorates/:name", "/elections/:election/:district"],
};
