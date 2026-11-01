/** A sitting state member's published electorate office details. */
export type StateContact = {
  address: string;
  postal: string | null;
  phone: string;
  email: string;
  links: { label: string; url: string }[];
  updated: string | null;
};

const SOCIAL: Record<string, string> = {
  "facebook.com": "Facebook",
  "instagram.com": "Instagram",
  "linkedin.com": "LinkedIn",
  "tiktok.com": "TikTok",
  "twitter.com": "X (Twitter)",
  "x.com": "X (Twitter)",
  "youtube.com": "YouTube",
};

/** The "Web" column is a comma-separated list: social networks are named, and anything else is the member's website. */
export function parseContactLinks(web: string): StateContact["links"] {
  const links: StateContact["links"] = [];
  for (const raw of web.split(",")) {
    let url: URL;
    try {
      url = new URL(raw.trim());
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    links.push({ label: SOCIAL[url.hostname.replace(/^www\./, "").toLowerCase()] ?? "Website", url: url.href });
  }
  return links;
}

/** "28/08/2026" -> "2026-08-28". */
function isoDate(date: string): string | null {
  const m = date.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function parseContact(row: Record<string, string>): StateContact {
  return {
    address: row.EOAddress.trim(),
    postal: row.POAddress.trim() || null,
    phone: row.Phone.trim(),
    email: row.Email.trim().toLowerCase(),
    links: parseContactLinks(row.Web),
    updated: isoDate(row.LastUpdated),
  };
}

const lettersOnly = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, "");

/** Whether a contact row belongs to the sitting member, so a by-election can't put one person's details under another's name. */
export function isSameMember(memberName: string | null, lastName: string): boolean {
  return !!memberName && !!lastName.trim() && lettersOnly(memberName).includes(lettersOnly(lastName));
}

/** A number for a tel: link: "(03) 9827 6655" -> "0398276655". */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
