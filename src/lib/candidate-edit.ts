/** Candidate records as stored in data/vic/candidates.json, and the rules for editing them. */
export type Source = { label: string; url: string; accessed?: string };

export type CandidatePhoto = {
  /** Served path, under /candidates/. */
  file: string;
  /** Shown on the site, e.g. "Supplied by the candidate". */
  credit: string;
  /** Private record of the candidate's permission; not shown on the site. */
  permission: { from: string; date: string; note: string };
};

export type Candidate = {
  district: string;
  name: string;
  party: string;
  status: "announced" | "nominated";
  website: string | null;
  /** Short factual bio in our own words; null until researched. */
  bio: string | null;
  /** Where each fact in the bio comes from. */
  sources: Source[];
  /** Set to true once a person has checked the bio against its sources. */
  reviewed: boolean;
  listed_by: Source;
  no_longer_listed?: boolean;
  photo?: CandidatePhoto | null;
};

export type ProfileInput = {
  website: string;
  bio: string;
  /** One source per line: "Label | https://..." */
  sources: string;
  reviewed: boolean;
};

export const MAX_BIO_LENGTH = 800;

function webUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export const formatSources = (sources: Source[]) => sources.map((s) => `${s.label} | ${s.url}`).join("\n");

/** Reads the sources box, keeping the date already recorded against a URL that's still listed. */
export function parseSources(text: string, previous: Source[] = []): { sources: Source[]; error?: string } {
  const sources: Source[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const split = line.lastIndexOf("|");
    const label = split === -1 ? "" : line.slice(0, split).trim();
    const url = split === -1 ? null : webUrl(line.slice(split + 1));
    if (!label || !url) return { sources: [], error: `Each source needs a label and a web address, like "VEC | https://www.vec.vic.gov.au". Couldn't read: ${line}` };
    const kept = previous.find((s) => webUrl(s.url) === url);
    sources.push({ label, url: kept && webUrl(kept.url) === url ? kept.url : url, ...(kept?.accessed && { accessed: kept.accessed }) });
  }
  return { sources };
}

/** The candidate with a profile edit applied, or the reason it can't be saved. */
export function applyProfile(candidate: Candidate, input: ProfileInput): { candidate: Candidate; error?: undefined } | { error: string; candidate?: undefined } {
  const websiteText = input.website.trim();
  const website = websiteText ? webUrl(websiteText) : null;
  if (websiteText && !website) return { error: "The campaign website must be a full web address starting with http:// or https://." };

  const bio = input.bio.trim() || null;
  if (bio && bio.length > MAX_BIO_LENGTH) return { error: `The summary is ${bio.length} characters. Keep it to ${MAX_BIO_LENGTH}.` };

  const { sources, error } = parseSources(input.sources, candidate.sources);
  if (error) return { error };
  if (bio && sources.length === 0) return { error: "A summary needs at least one source, so readers can check it." };
  if (input.reviewed && !bio) return { error: "There's no summary to mark as reviewed." };

  // Keep an unchanged address exactly as it was, so a save doesn't rewrite it (for example by adding a trailing slash).
  const unchanged = candidate.website && webUrl(candidate.website) === website;
  return { candidate: { ...candidate, website: unchanged ? candidate.website : website, bio, sources, reviewed: input.reviewed } };
}

/** Today's permission record, or the reason it's incomplete. A photo can't be added without one. */
export function parsePermission(input: { from: string; date: string; note: string }): { permission: CandidatePhoto["permission"]; error?: undefined } | { error: string; permission?: undefined } {
  const from = input.from.trim();
  const date = input.date.trim();
  const note = input.note.trim();
  if (!from || !note) return { error: "A photo needs a record of permission: who gave it and how." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return { error: "Enter the date permission was given." };
  return { permission: { from, date, note } };
}

export const candidateKey = (district: string, name: string) => `${district}|${name.toLowerCase().replace(/[^a-z]/g, "")}`;

/**
 * A refreshed listing merged over the existing record. Anything edited by hand survives, including
 * a website that was deliberately removed; only a candidate new to the list takes the listed one.
 */
export function mergeListed(previous: Candidate | undefined, listed: { district: string; name: string; party: string; website: string | null; listed_by: Source }): Candidate {
  return {
    district: listed.district,
    name: listed.name,
    party: listed.party,
    status: previous?.status ?? "announced",
    website: previous ? previous.website : listed.website,
    bio: previous?.bio ?? null,
    sources: previous?.sources ?? [],
    reviewed: previous?.reviewed ?? false,
    listed_by: listed.listed_by,
    ...(previous?.photo && { photo: previous.photo }),
  };
}

/** The file name for a processed photo. The hash changes with the image, so the CDN can't keep serving an old one. */
export function photoFileName(district: string, name: string, hash: string): string {
  const slug = `${district}-${name}`.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug}-${hash.slice(0, 8)}.webp`;
}
