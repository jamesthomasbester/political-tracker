import type { Metadata } from "next";

/** The one address the site is indexed under. www redirects here (next.config.ts). */
export const SITE_URL = "https://political-tracker.com";
export const SITE_NAME = "Political Tracker";

/** The election currently featured on the home page. Update or remove it once the next one takes over. */
export const FEATURED_ELECTION = { href: "/elections/vic-2026", headerLabel: "2026 Victorian election guide", homeLabel: "Find Victorian election candidates" };

/** Search results cut titles off at about this length, so the brand is only added where it fits. */
const MAX_BRANDED_TITLE = 65;

/** Adds the site's name where the title still fits in a search result with it. */
export function brandedTitle(title: string): string {
  const branded = `${title} | ${SITE_NAME}`;
  return branded.length <= MAX_BRANDED_TITLE ? branded : title;
}

/** Shortens a description for search results, at a word boundary. */
export function clip(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** Whether a page with these query parameters is a search result rather than a place of its own. */
export function isOpenEndedSearch(...values: (string | string[] | undefined)[]): boolean {
  return values.some((v) => (typeof v === "string" ? v.trim() !== "" : Array.isArray(v) && v.length > 0));
}

/**
 * A page's title, description, canonical address and share preview, all from the same values.
 * `path` is the page's preferred address: filtered or sorted views pass their unfiltered page, so
 * they aren't indexed as duplicates. Open-ended searches stay crawlable but set `noindex`.
 */
export function pageMeta({ title, description, path, noindex = false }: { title: string; description: string; path: string; noindex?: boolean }): Metadata {
  const fullTitle = brandedTitle(title);
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: path },
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: "en_AU",
      type: "website",
      images: [{ url: "/brand/share.png", width: 1200, height: 630, alt: SITE_NAME }],
    },
    twitter: { card: "summary_large_image", title, description, images: ["/brand/share.png"] },
  };
}

/** Prefilled email for reporting a mistake in one record. */
export function correctionHref(record: string, path: string): string {
  const subject = `Correction: ${record}`;
  const body = `Page: ${SITE_URL}${path}\nRecord: ${record}\n\nWhat looks wrong, and a source if you have one:\n`;
  return `mailto:support@political-tracker.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
