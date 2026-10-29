import { parseMarkdown, type Block, type Inline } from "@/lib/markdown";

/**
 * Renders imported Markdown as React elements (see src/lib/markdown.ts).
 * Headings are demoted to fit under the page's own section heading.
 */
export function Markdown({ source, headingLevel = 3 }: { source: string; headingLevel?: 3 | 4 }) {
  return <div className="space-y-3 leading-relaxed">{renderBlocks(parseMarkdown(source), headingLevel)}</div>;
}

function renderBlocks(blocks: Block[], headingLevel: number): React.ReactNode[] {
  return blocks.map((b, i) => {
    switch (b.type) {
      case "p":
        return <p key={i}>{renderInline(b.children)}</p>;
      case "heading": {
        const Tag = (b.level <= 3 ? `h${headingLevel}` : `h${Math.min(headingLevel + 1, 6)}`) as "h3" | "h4";
        return (
          <Tag key={i} className="pt-2 font-semibold">
            {renderInline(b.children)}
          </Tag>
        );
      }
      case "ul":
      case "ol": {
        const List = b.type;
        return (
          <List key={i} className={`space-y-1 pl-6 ${b.type === "ul" ? "list-disc" : "list-decimal"}`}>
            {b.items.map((item, j) => (
              <li key={j}>{renderInline(item)}</li>
            ))}
          </List>
        );
      }
      case "quote":
        return (
          <blockquote key={i} className="space-y-2 border-l-2 border-axis pl-4 text-ink-2">
            {renderBlocks(b.blocks, headingLevel)}
          </blockquote>
        );
      case "code":
        return (
          <pre key={i} className="overflow-x-auto rounded-md bg-grid p-3 text-sm whitespace-pre-wrap">
            {b.text}
          </pre>
        );
      case "hr":
        return <hr key={i} className="border-line" />;
    }
  });
}

function renderInline(nodes: Inline[]): React.ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case "text":
        return n.text;
      case "code":
        return (
          <code key={i} className="rounded bg-grid px-1 text-[0.9em]">
            {n.text}
          </code>
        );
      case "strong":
        return <strong key={i}>{renderInline(n.children)}</strong>;
      case "em":
        return <em key={i}>{renderInline(n.children)}</em>;
      case "link":
        return (
          <a key={i} href={n.href} className="link" rel="nofollow noopener noreferrer">
            {renderInline(n.children)}
          </a>
        );
    }
  });
}
