import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksText, parseInline, parseMarkdown, safeUrl } from "../src/lib/markdown";

test("links keep their text and an allowed URL", () => {
  assert.deepEqual(parseInline("see [the bill](https://example.org/bill) now"), [
    { type: "text", text: "see " },
    { type: "link", href: "https://example.org/bill", children: [{ type: "text", text: "the bill" }] },
    { type: "text", text: " now" },
  ]);
});

test("unsafe URL schemes are dropped, keeping only the link text", () => {
  for (const url of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", " data:text/html,<b>x</b>", "vbscript:msgbox", "/relative/path", "//evil.example"]) {
    const nodes = parseInline(`[click](${url})`);
    assert.ok(!nodes.some((n) => n.type === "link"), `should not link ${JSON.stringify(url)}`);
    assert.equal(nodes.map((n) => (n.type === "text" ? n.text : "")).join(""), "click");
  }
  assert.equal(safeUrl("mailto:someone@example.org"), "mailto:someone@example.org");
  assert.equal(safeUrl("javascript:void(0)"), null);
});

test("raw HTML is kept as literal text, never as markup", () => {
  const blocks = parseMarkdown('<script>alert("x")</script> and <b>bold</b>');
  assert.equal(blocks.length, 1);
  assert.equal(blocksText(blocks), '<script>alert("x")</script> and <b>bold</b>');
  assert.ok(!JSON.stringify(blocks).includes('"type":"html"'));
});

test("autolinks only for safe schemes", () => {
  assert.equal(parseInline("<https://aph.gov.au>")[0].type, "link");
  assert.equal(parseInline("<javascript:alert(1)>")[0].type, "text");
});

test("link destinations with balanced parentheses", () => {
  const [link] = parseInline("[logging](https://en.wikipedia.org/wiki/Logging_(disambiguation))");
  assert.equal(link.type, "link");
  assert.equal(link.type === "link" && link.href, "https://en.wikipedia.org/wiki/Logging_(disambiguation)");
});

test("real They Vote For You summary structure: paragraphs, heading, list, nested quote", () => {
  const source =
    "The majority voted against [amendments](https://www.openaustralia.org.au/senate/?gid=1) introduced by Senator X.\r\n\r\n" +
    "### Amendment text\r\n\r\n*SHEET 2516*\r\n\r\n> *(1) Clause 6, omit paragraph (b).*\r\n>\r\n>> *(e) to promote safety*\r\n\r\n" +
    "The bill will prohibit:\r\n\r\n* importing illegal timber; and\r\n* processing it";
  const blocks = parseMarkdown(source);
  assert.deepEqual(blocks.map((b) => b.type), ["p", "heading", "p", "quote", "p", "ul"]);
  const quote = blocks[3];
  assert.ok(quote.type === "quote" && quote.blocks.some((b) => b.type === "quote"), "nested quote preserved");
  const list = blocks[5];
  assert.ok(list.type === "ul" && list.items.length === 2);
  assert.ok(!blocksText(blocks).includes("]("), "no raw link syntax left in text");
  assert.ok(!blocksText(blocks).includes("###"), "no raw heading markers left in text");
});

test("underscores inside words and URLs are not emphasis", () => {
  assert.deepEqual(parseInline("snake_case_name"), [{ type: "text", text: "snake_case_name" }]);
  assert.equal(parseInline("*emphasis*")[0].type, "em");
  assert.equal(parseInline("**strong**")[0].type, "strong");
});
