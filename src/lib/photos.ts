/**
 * Licences a Commons photo may carry to be shown here: Creative Commons
 * Attribution (optionally ShareAlike), CC0, or public domain. Each needs at
 * most a credit, which the site shows. Anything else (NonCommercial,
 * NoDerivatives, GFDL, other national licences) is left out.
 */
export function allowedLicense(name: string): boolean {
  const n = name.trim();
  return /^CC BY(-SA)? \d\.\d( [a-z]{2})?$/i.test(n) || /^CC0( 1\.0)?$/i.test(n) || /^public domain$/i.test(n);
}

/** Commons metadata is HTML; keep the text. */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
