/**
 * A small, safe Markdown parser for imported summaries (They Vote For You
 * division summaries use links, headings, lists, emphasis and nested quotes).
 *
 * It returns a plain AST that <Markdown> renders as React elements, never as
 * HTML strings, so raw HTML in the source can only ever appear as text. Links
 * are kept only for http(s) and mailto URLs; anything else (javascript:, data:,
 * vbscript:, relative paths) is rendered as the link text alone.
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: Inline[] };

export type Block =
  | { type: "p"; children: Inline[] }
  | { type: "heading"; level: number; children: Inline[] }
  | { type: "ul" | "ol"; items: Inline[][] }
  | { type: "quote"; blocks: Block[] }
  | { type: "code"; text: string }
  | { type: "hr" };

const SAFE_SCHEMES = ["http:", "https:", "mailto:"];

/** Returns the URL if it is absolute and uses an allowed scheme, else null. */
export function safeUrl(raw: string): string | null {
  // Browsers ignore control characters and whitespace inside schemes ("java\tscript:").
  const cleaned = raw.trim().replace(/[\u0000-\u001f\u007f\s]/g, "");
  let url: URL;
  try {
    url = new URL(cleaned);
  } catch {
    return null;
  }
  return SAFE_SCHEMES.includes(url.protocol.toLowerCase()) ? url.href : null;
}

// ---------- blocks ----------

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const UL_ITEM = /^\s*[-*+]\s+(.*)$/;
const OL_ITEM = /^\s*\d+[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s*```/;

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    if (FENCE.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
      i++; // closing fence (or end of input)
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, children: parseInline(heading[2]) });
      i++;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) inner.push(lines[i++].match(QUOTE)![1]);
      blocks.push({ type: "quote", blocks: parseMarkdown(inner.join("\n")) });
      continue;
    }

    const listType = UL_ITEM.test(line) ? "ul" : OL_ITEM.test(line) ? "ol" : null;
    if (listType) {
      const pattern = listType === "ul" ? UL_ITEM : OL_ITEM;
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(pattern);
        if (m) items.push(m[1]);
        else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) items[items.length - 1] += " " + lines[i].trim();
        else break;
        i++;
      }
      blocks.push({ type: listType, items: items.map(parseInline) });
      continue;
    }

    // Paragraph: consecutive lines until a blank line or another block starts.
    const text: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !HEADING.test(lines[i]) &&
      !QUOTE.test(lines[i]) &&
      !UL_ITEM.test(lines[i]) &&
      !OL_ITEM.test(lines[i]) &&
      !FENCE.test(lines[i]) &&
      !HR.test(lines[i])
    ) {
      text.push(lines[i++].trim());
    }
    blocks.push({ type: "p", children: parseInline(text.join(" ")) });
  }
  return blocks;
}

// ---------- inline ----------

/** Index of the ")" closing a link destination, allowing balanced parentheses inside it. */
function closingParen(s: string, start: number): number {
  let depth = 0;
  for (let j = start; j < s.length; j++) {
    const ch = s[j];
    if (ch === "\\") j++;
    else if (ch === "(") depth++;
    else if (ch === ")") {
      if (depth === 0) return j;
      depth--;
    } else if (ch === "\n") return -1;
  }
  return -1;
}

/** Index of "]" closing link text, allowing nested brackets. */
function closingBracket(s: string, start: number): number {
  let depth = 0;
  for (let j = start; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === "[") depth++;
    else if (s[j] === "]") {
      if (depth === 0) return j;
      depth--;
    }
  }
  return -1;
}

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push({ type: "text", text });
    text = "";
  };

  let i = 0;
  while (i < s.length) {
    const ch = s[i];

    if (ch === "\\" && i + 1 < s.length && /[\\`*_{}\[\]()#+\-.!>]/.test(s[i + 1])) {
      text += s[i + 1];
      i += 2;
      continue;
    }

    if (ch === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > i) {
        flush();
        out.push({ type: "code", text: s.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    if (ch === "*" || ch === "_") {
      const strong = s[i + 1] === ch;
      const marker = strong ? ch + ch : ch;
      const start = i + marker.length;
      const end = s.indexOf(marker, start);
      // "_" only counts at word boundaries, so snake_case and URLs are left alone.
      const boundaryOk = ch === "*" || ((i === 0 || /\W/.test(s[i - 1])) && (end + marker.length >= s.length || /\W/.test(s[end + marker.length])));
      if (end > start && !/\s/.test(s[start]) && !/\s/.test(s[end - 1]) && boundaryOk) {
        flush();
        const children = parseInline(s.slice(start, end));
        out.push(strong ? { type: "strong", children } : { type: "em", children });
        i = end + marker.length;
        continue;
      }
    }

    if (ch === "[") {
      const close = closingBracket(s, i + 1);
      if (close > 0 && s[close + 1] === "(") {
        const end = closingParen(s, close + 2);
        if (end > 0) {
          const label = parseInline(s.slice(i + 1, close));
          // Destination may be followed by an optional "title".
          const dest = s.slice(close + 2, end).trim().replace(/\s+"[^"]*"$/, "").replace(/^<|>$/g, "");
          const href = safeUrl(dest);
          flush();
          if (href) out.push({ type: "link", href, children: label });
          else out.push(...label);
          i = end + 1;
          continue;
        }
      }
    }

    if (ch === "<") {
      const m = s.slice(i).match(/^<([a-z][a-z0-9+.-]*:[^<>\s]+)>/i);
      if (m) {
        flush();
        const href = safeUrl(m[1]);
        out.push(href ? { type: "link", href, children: [{ type: "text", text: m[1] }] } : { type: "text", text: m[1] });
        i += m[0].length;
        continue;
      }
    }

    text += ch;
    i++;
  }
  flush();
  return out;
}

/** Plain-text version, for previews and length checks. */
export function inlineText(nodes: Inline[]): string {
  return nodes.map((n) => (n.type === "text" || n.type === "code" ? n.text : inlineText(n.children))).join("");
}

export function blocksText(blocks: Block[]): string {
  return blocks
    .map((b) =>
      b.type === "p" || b.type === "heading"
        ? inlineText(b.children)
        : b.type === "ul" || b.type === "ol"
          ? b.items.map(inlineText).join(" ")
          : b.type === "quote"
            ? blocksText(b.blocks)
            : b.type === "code"
              ? b.text
              : "",
    )
    .join(" ");
}
