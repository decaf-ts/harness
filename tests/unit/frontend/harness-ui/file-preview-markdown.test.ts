import { readFileSync } from "node:fs";
import * as path from "node:path";
import {
  isSafeMarkdownHref,
  parseChatMarkdown,
  tokenizeChatMarkdownInline,
  type ChatMarkdownBlock,
  type ChatMarkdownHeadingBlock,
  type ChatMarkdownListBlock,
  type ChatMarkdownTableBlock,
} from "../../../../plugins/chat/src/shared/markdown";
import { describe, it, expect } from "vitest";

const ROOT = path.resolve(__dirname, "../../../..");
const PREVIEW_DIR =
  "src/ui/harness/workspaces/harness-file-preview";

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

describe("file preview shared markdown parser", () => {
  it("C1 file preview uses the shared parseChatMarkdown parser and keeps no private parser", () => {
    const component = read(`${PREVIEW_DIR}/harness-file-preview.component.ts`);
    const template = read(`${PREVIEW_DIR}/harness-file-preview.component.html`);
    const theme = read(`${PREVIEW_DIR}/theme.ts`);

    expect(component).toMatch(
      /import\s*\{[^}]*\bparseChatMarkdown\b[^}]*\}\s*from\s*["']@decaf-ts\/harness-chat\/shared["']/s
    );
    expect(component).toMatch(
      /import\s*\{[^}]*\bisSafeMarkdownHref\b[^}]*\}\s*from\s*["']@decaf-ts\/harness-chat\/shared["']/s
    );
    expect(component).toContain("parseChatMarkdown(segment.markdown)");

    // No private markdown parser or preview-local markdown block model survives.
    expect(component).not.toMatch(/\bfunction\s+parseMarkdown\b/);
    expect(component).not.toMatch(/\bfunction\s+tokenizeInline\b/);
    expect(component).not.toMatch(/\binterface\s+MarkdownBlock\b/);
    expect(component).not.toMatch(/\binterface\s+InlineToken\b/);
    expect(theme).not.toMatch(/\binterface\s+MarkdownBlock\b/);
    expect(theme).not.toMatch(/\binterface\s+InlineToken\b/);

    // Links are checked through the shared policy. Raw HTML of the file enters in one place, as a
    // string that Angular sanitizes: the component never turns the sanitizer off.
    expect(component).toContain("isSafeMarkdownHref(token.href)");
    expect(template.match(/innerHTML/g)).toHaveLength(1);
    expect(template).toContain('[innerHTML]="htmlOf(');
    expect(component).not.toContain("bypassSecurityTrust");
    expect(template).toContain("[attr.rel]");
    expect(template).toContain("noopener noreferrer");
    expect(template).toContain("[attr.target]");
    expect(template).not.toContain("outerHTML");
  });

  it("C2 parseChatMarkdown covers headings, nested lists, tables, quotes and code", () => {
    const source = [
      "# Title",
      "",
      "## Subtitle",
      "",
      "Paragraph with `inline`, **bold**, *italic* and [safe](https://example.com).",
      "",
      "> Quoted guidance",
      "",
      "- outer",
      "  - inner one",
      "  - inner two",
      "    1. deep",
      "",
      "1. first",
      "2. second",
      "",
      "| Name | Value |",
      "| --- | --- |",
      "| one | `two` |",
      "",
      "```ts",
      "const answer = 42;",
      "```",
      "",
      "---",
    ].join("\n");
    const blocks = parseChatMarkdown(source);
    const types = blocks.map((block: ChatMarkdownBlock) => block.type);

    expect(types).toEqual([
      "heading",
      "heading",
      "paragraph",
      "quote",
      "list",
      "list",
      "table",
      "code",
      "hr",
    ]);

    const h1 = blocks[0] as ChatMarkdownHeadingBlock;
    expect(h1.level).toBe(1);
    expect(h1.inline).toEqual([{ type: "text", value: "Title" }]);

    const paragraph = blocks[2];
    expect(paragraph.type).toBe("paragraph");
    if (paragraph.type === "paragraph") {
      expect(paragraph.inline.map((token) => token.type)).toEqual([
        "text",
        "code",
        "text",
        "strong",
        "text",
        "em",
        "text",
        "link",
        "text",
      ]);
      expect(paragraph.inline.find((token) => token.type === "code")).toEqual({
        type: "code",
        value: "inline",
      });
    }

    const quote = blocks[3];
    expect(quote.type).toBe("quote");
    if (quote.type === "quote") {
      expect(quote.inline).toEqual([{ type: "text", value: "Quoted guidance" }]);
    }

    const unordered = blocks[4] as ChatMarkdownListBlock;
    expect(unordered.ordered).toBe(false);
    expect(unordered.items).toHaveLength(1);
    expect(unordered.items[0].inline).toEqual([{ type: "text", value: "outer" }]);
    expect(unordered.items[0].children).toHaveLength(1);
    expect(unordered.items[0].children[0].ordered).toBe(false);
    expect(
      unordered.items[0].children[0].items.map((item) => item.inline)
    ).toEqual([
      [{ type: "text", value: "inner one" }],
      [{ type: "text", value: "inner two" }],
    ]);
    const nested = unordered.items[0].children[0].items[1].children;
    expect(nested).toHaveLength(1);
    expect(nested[0].ordered).toBe(true);
    expect(nested[0].items[0].inline).toEqual([{ type: "text", value: "deep" }]);

    const ordered = blocks[5] as ChatMarkdownListBlock;
    expect(ordered.ordered).toBe(true);
    expect(ordered.start).toBe(1);
    expect(ordered.items).toHaveLength(2);

    const table = blocks[6] as ChatMarkdownTableBlock;
    expect(table.header).toEqual([
      [{ type: "text", value: "Name" }],
      [{ type: "text", value: "Value" }],
    ]);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0][1]).toEqual([{ type: "code", value: "two" }]);

    const code = blocks[7];
    expect(code.type).toBe("code");
    if (code.type === "code") {
      expect(code.language).toBe("ts");
      expect(code.code).toBe("const answer = 42;");
    }
  });

  it("C3 parseChatMarkdown keeps unsafe links as text and safe links as links", () => {
    const unsafe = [
      "javascript:alert",
      "data:text/html,hello",
      "//evil.example",
      "/\\evil.example",
      "\\evil.example",
      "HTTPS://\\evil.example",
    ];
    for (const href of unsafe) {
      expect({ href, safe: isSafeMarkdownHref(href) }).toEqual({ href, safe: false });
      const tokens = tokenizeChatMarkdownInline(`[label](${href})`);
      expect({ href, tokens }).toEqual({ href, tokens: [{ type: "text", value: "label" }] });
    }

    const safe: Array<[string, string]> = [
      ["https://example.com/a", "https://example.com/a"],
      ["http://example.com", "http://example.com"],
      ["mailto:user@example.com", "mailto:user@example.com"],
      ["/local", "/local"],
      ["./foo.md", "./foo.md"],
      ["../guide.md", "../guide.md"],
      ["docs/guide.md", "docs/guide.md"],
      ["#anchor", "#anchor"],
    ];
    for (const [href, expected] of safe) {
      expect({ href, safe: isSafeMarkdownHref(href) }).toEqual({ href, safe: true });
      expect({ href, tokens: tokenizeChatMarkdownInline(`[label](${href})`) }).toEqual({
        href,
        tokens: [{ type: "link", value: "label", href: expected }],
      });
    }

    const mixed = parseChatMarkdown(
      "[ok](https://example.com) and [bad](javascript:alert) and [rel](./doc.md)"
    );
    expect(mixed).toEqual([
      {
        type: "paragraph",
        inline: [
          { type: "link", value: "ok", href: "https://example.com" },
          { type: "text", value: " and " },
          { type: "text", value: "bad" },
          { type: "text", value: " and " },
          { type: "link", value: "rel", href: "./doc.md" },
        ],
      },
    ]);
  });
});
