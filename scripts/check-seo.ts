/**
 * Fetches one page per template from a running site and fails if search basics have slipped: a
 * shared title, a wrong canonical, a missing record answering 200, or a sitemap URL that redirects.
 *
 *   npm run check:seo                                  checks https://political-tracker.com
 *   npm run check:seo -- http://localhost:3000         checks a local `npm run build && npm start`
 *
 * Against a local server the www redirect is tested by sending the www Host header.
 */
import http from "node:http";
import https from "node:https";

const SITE = "https://political-tracker.com";
const WWW = "www.political-tracker.com";
const base = (process.argv[2] ?? SITE).replace(/\/$/, "");
const local = base !== SITE;

type Res = { status: number; location: string | null; body: string };

function get(url: string, host?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https:") ? https : http;
    const req = client.get(url, { headers: { "user-agent": "political-tracker-seo-check", "accept-encoding": "identity", ...(host ? { host } : {}) } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location ?? null, body }));
    });
    req.on("error", reject);
    req.setTimeout(60_000, () => req.destroy(new Error(`timed out: ${url}`)));
  });
}

const failures: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) failures.push(message);
};

const unescape = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');
function headOf(html: string) {
  const head = html.slice(0, html.indexOf("</head>") + 1 || undefined);
  const tag = (re: RegExp) => {
    const m = head.match(re);
    return m ? unescape(m[1]) : null;
  };
  return {
    title: tag(/<title[^>]*>([^<]*)<\/title>/),
    description: tag(/<meta name="description" content="([^"]*)"/),
    canonical: tag(/<link rel="canonical" href="([^"]*)"/),
    ogTitle: tag(/<meta property="og:title" content="([^"]*)"/),
    robots: tag(/<meta name="robots" content="([^"]*)"/),
  };
}

// Preferred address of one page per template, with the canonical each should declare.
const TEMPLATES = [
  "/",
  "/members/10007",
  "/members/10007/interests",
  "/members/10007/donations",
  "/members/10007/election",
  "/electorates/Kooyong",
  "/elections",
  "/elections/vic-2026",
  "/elections/vic-2026/melbourne",
  "/compare",
  "/policies",
  "/policies/1",
  "/interests",
  "/donations",
  "/donations/donors/mineralogy",
  "/divisions",
  "/statistics",
  "/about",
];

// Views that must point at their unfiltered page, and whether they stay out of the index.
const VARIANTS: [path: string, canonical: string, noindex: boolean][] = [
  ["/?q=3000", "/", true],
  ["/?house=senate", "/", false],
  ["/divisions?q=housing", "/divisions", true],
  ["/elections/vic-2026?sort=name", "/elections/vic-2026", false],
  ["/members/10007/interests?view=holder", "/members/10007/interests", false],
];

const MISSING = ["/members/99999999", "/members/99999999/interests", "/members/99999999/donations", "/policies/99999999", "/donations/recipients/no-such-recipient", "/elections/no-such-election", "/divisions/99999999", "/electorates/Nowhere-At-All", "/donations/donors/no-such-donor-at-all", "/elections/vic-2026/no-such-district", "/no-such-page"];

async function main() {
  const seenTitles = new Map<string, string>();
  const seenDescriptions = new Map<string, string>();
  for (const path of TEMPLATES) {
    const res = await get(base + path);
    check(res.status === 200, `${path}: expected 200, got ${res.status}`);
    const h = headOf(res.body);
    check(!!h.title && h.title !== "Political Tracker", `${path}: fallback title "${h.title}"`);
    if (h.title) {
      check(!seenTitles.has(h.title), `${path}: same title as ${seenTitles.get(h.title)}: "${h.title}"`);
      seenTitles.set(h.title, path);
    }
    check(!!h.description, `${path}: no description in the <head>`);
    if (h.description) {
      check(!seenDescriptions.has(h.description), `${path}: same description as ${seenDescriptions.get(h.description)}`);
      seenDescriptions.set(h.description, path);
    }
    const wanted = path === "/" ? SITE : SITE + path;
    check(h.canonical === wanted, `${path}: canonical is ${h.canonical}, expected ${wanted}`);
    check(!!h.ogTitle, `${path}: no og:title`);
    check(!h.robots?.includes("noindex"), `${path}: unexpectedly noindex`);
  }

  for (const [path, canonical, noindex] of VARIANTS) {
    const h = headOf((await get(base + path)).body);
    const wanted = canonical === "/" ? SITE : SITE + canonical;
    check(h.canonical === wanted, `${path}: canonical is ${h.canonical}, expected ${wanted}`);
    check(!!h.robots?.includes("noindex") === noindex, `${path}: robots is "${h.robots}", expected ${noindex ? "noindex" : "indexable"}`);
  }

  for (const path of MISSING) {
    const { status } = await get(base + path);
    check(status === 404, `${path}: a missing record should be 404, got ${status}`);
  }

  // Aliases and the preferred host.
  const alias = await get(`${base}/electorates/kooyong`);
  check([301, 308].includes(alias.status) && alias.location === "/electorates/Kooyong", `/electorates/kooyong: got ${alias.status} to ${alias.location}`);
  const deep = "/elections/vic-2026/melbourne?utm_source=check&x=1";
  const www = local ? await get(base + deep, WWW) : await get(`https://${WWW}${deep}`);
  // The CDN may reorder query parameters, which is harmless, so they're compared sorted.
  const sameUrl = (a: string | null, b: string) => {
    if (!a) return false;
    const [x, y] = [new URL(a), new URL(b)];
    x.searchParams.sort();
    y.searchParams.sort();
    return x.href === y.href;
  };
  check([301, 308].includes(www.status) && sameUrl(www.location, SITE + deep), `www${deep}: got ${www.status} to ${www.location}, expected a permanent redirect to ${SITE}${deep}`);

  // Crawl files.
  const robots = await get(`${base}/robots.txt`);
  check(robots.status === 200 && robots.body.includes(`Sitemap: ${SITE}/sitemap.xml`), "/robots.txt: missing or doesn't name the sitemap");
  const sitemap = await get(`${base}/sitemap.xml`);
  check(sitemap.status === 200, `/sitemap.xml: got ${sitemap.status}`);
  const urls = [...sitemap.body.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => unescape(m[1]));
  check(urls.length > 1000, `/sitemap.xml: only ${urls.length} URLs`);
  check(urls.every((u) => u === SITE || u.startsWith(`${SITE}/`)), "/sitemap.xml: a URL isn't on the preferred host");
  check(new Set(urls).size === urls.length, "/sitemap.xml: duplicate URLs");
  const families = new Map<string, string>();
  for (const u of urls) {
    const path = u.slice(SITE.length) || "/";
    const family = path.split("/").slice(0, 3).map((part) => (/^\d+$/.test(part) ? "#" : part)).join("/").slice(0, 24) + (path.split("/").length > 3 ? "/…" + path.split("/").at(-1)!.replace(/^\d+$/, "#") : "");
    const key = path.startsWith("/members/") || path.startsWith("/divisions/") || path.startsWith("/policies/") || path.startsWith("/electorates/") || path.startsWith("/parties/") || path.startsWith("/donations/") ? family : path;
    if (!families.has(key)) families.set(key, path);
  }
  for (const path of [...families.values()].slice(0, 40)) {
    const { status, location } = await get(base + path);
    check(status === 200, `sitemap ${path}: got ${status}${location ? ` to ${location}` : ""}`);
  }

  console.log(`Checked ${TEMPLATES.length} templates, ${VARIANTS.length} filtered views, ${MISSING.length} missing records and ${urls.length} sitemap URLs (${Math.min(families.size, 40)} fetched).`);
  if (failures.length) {
    console.error(`\n${failures.length} problem${failures.length === 1 ? "" : "s"}:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("All good.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
