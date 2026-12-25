/**
 * @module harness-core/tests/unit/markdown.test
 * @summary The Markdown reader without its component: the tree it reads, the links it accepts, a growing source and hostile ones.
 */
import { describe, expect, it } from "vitest";
import {
  MARKDOWN_MAX_DEPTH,
  headingSlug,
  isSafeMarkdownHref,
  markdownText,
  parseMarkdown,
  type MarkdownNode,
} from "../../src/ui/components/markdown/parse";
import { StreamingMarkdown, completeMarkdown } from "../../src/ui/components/markdown/streaming";

const stream = (text: string): readonly MarkdownNode[] => new StreamingMarkdown().update(text);

/** The leaves of a tree in document order; a formatted one gives its kind, from outside in, with its address. */
function tokens(blocks: readonly MarkdownNode[]): { type: string; value: string; href?: string }[] {
  const found: { type: string; value: string; href?: string }[] = [];
  const kinds: Record<string, string> = { strong: "strong", emphasis: "em", delete: "del", link: "link" };
  const walk = (node: MarkdownNode, type: string, href?: string): void => {
    if (node.type === "text" || node.type === "inlineCode") {
      const own = node.type === "inlineCode" ? "code" : "";
      found.push({ type: [type, own].filter(Boolean).join(" ") || "text", value: node.value, ...(href ? { href } : {}) });
    } else if ("children" in node) {
      const inside = [type, kinds[node.type] ?? ""].filter(Boolean).join(" ");
      for (const child of node.children) walk(child, inside, node.type === "link" ? node.url : href);
    }
  };
  for (const block of blocks) walk(block, "");
  return found;
}

/** A growing source read whole, keeping nothing from one update to the next. */
function whole(text: string): readonly MarkdownNode[] {
  const { source } = completeMarkdown(text);
  return parseMarkdown(source);
}

/** Everything but the positions of the source. */
const plain = (blocks: readonly MarkdownNode[]): unknown =>
  JSON.parse(JSON.stringify(blocks, (key, value) => (key === "position" ? undefined : value)));

const SAMPLE = [
  "# A **bold** title",
  "",
  "Some **bold words**, *italic*, _more_ and `code` here,",
  "then a [link](https://a.test/path) and **more",
  "bold** text.",
  "",
  "> quoted **words** and `x`",
  "",
  "- item **one**",
  "- see [docs](./docs)",
  "  - nested *deep*",
  "",
  "1. first `a`",
  "",
  "| head | **strong** |",
  "| --- | --- |",
  "| `cell` | [out](https://b.test) |",
  "",
  "```js",
  "const a = b ** c;",
  "```",
  "",
  "The **end**",
].join("\n");

const CASES: [string, { type: string; value: string; href?: string }[]][] = [
  ["[w](https://a.test/x_(y))", [{ type: "link", value: "w", href: "https://a.test/x_(y)" }]],
  [
    "in [0, 1) with **bold** and [docs](./d)",
    [
      { type: "text", value: "in [0, 1) with " },
      { type: "strong", value: "bold" },
      { type: "text", value: " and " },
      { type: "link", value: "docs", href: "./d" },
    ],
  ],
  [
    "**see [docs](./d) here**",
    [
      { type: "strong", value: "see " },
      { type: "strong link", value: "docs", href: "./d" },
      { type: "strong", value: " here" },
    ],
  ],
  ["[**bold**](./d)", [{ type: "link strong", value: "bold", href: "./d" }]],
  ["***both***", [{ type: "em strong", value: "both" }]],
  ["2 * 3 * 4", [{ type: "text", value: "2 * 3 * 4" }]],
  ["\\*literal\\*", [{ type: "text", value: "*literal*" }]],
  ["snake_case_name", [{ type: "text", value: "snake_case_name" }]],
  ["~~gone~~", [{ type: "del", value: "gone" }]],
  ["10~20 and 30~40", [{ type: "text", value: "10~20 and 30~40" }]],
  [
    "go https://a.test/x now",
    [
      { type: "text", value: "go " },
      { type: "link", value: "https://a.test/x", href: "https://a.test/x" },
      { type: "text", value: " now" },
    ],
  ],
  ["`` a ` b ``", [{ type: "code", value: "a ` b" }]],
  ["[t](https://a.test \"Title\")", [{ type: "link", value: "t", href: "https://a.test" }]],
  [
    "_init [docs](./d) word _",
    [
      { type: "text", value: "_init " },
      { type: "link", value: "docs", href: "./d" },
      { type: "text", value: " word _" },
    ],
  ],
  ["[click](javascript:alert(1))", [{ type: "text", value: "click" }]],
  [
    "[docs][1] end\n\n[1]: https://a.test/ref",
    [
      { type: "link", value: "docs", href: "https://a.test/ref" },
      { type: "text", value: " end" },
    ],
  ],
];

describe("what the reader reads", () => {
  it.each(CASES)("reads %j", (source, expected) => {
    expect(tokens(parseMarkdown(source))).toEqual(expected);
  });

  it.each(CASES)("reads %j the same way while it grows, once it is whole", (source, expected) => {
    expect(tokens(stream(`${source}\n\n`))).toEqual(expected);
  });

  it("covers headings, nested lists, tables, quotes, code and rules", () => {
    const blocks = parseMarkdown(
      "# Title\n\n## Sub\n\ntext\n\n> Quoted\n\n- outer\n  - one\n  - two\n    1. deep\n\n1. first\n2. second\n\n| Name | Value |\n| --- | --- |\n| `a \\| b` | c \\| d |\n| short |\n\n```ts\nconst answer = 42;\n```\n\n---"
    );
    expect(blocks.map(({ type }) => type)).toEqual(["heading", "heading", "paragraph", "blockquote", "list", "list", "table", "code", "thematicBreak"]);
    expect(blocks[4]).toMatchObject({
      ordered: false,
      children: [{ children: [{ type: "paragraph" }, { type: "list", children: [{}, { children: [{ type: "paragraph" }, { type: "list", ordered: true }] }] }] }],
    });
    expect(blocks[5]).toMatchObject({ ordered: true, start: 1, children: [{}, {}] });
    expect(blocks[6]).toMatchObject({
      children: [{}, { children: [{ children: [{ type: "inlineCode", value: "a | b" }] }, { children: [{ value: "c | d" }] }] }, { children: [{}, { children: [] }] }],
    });
    expect(blocks[7]).toMatchObject({ lang: "ts", value: "const answer = 42;" });
  });

  it("nests a list in a quote and code in a list item, and breaks a line", () => {
    expect(parseMarkdown("> - a\n> - b")).toMatchObject([{ type: "blockquote", children: [{ type: "list", children: [{}, {}] }] }]);
    expect(parseMarkdown("1. a\n\n   ```js\n   x\n   ```\n2. b")).toMatchObject([{ type: "list", spread: true, children: [{ children: [{ type: "paragraph" }, { type: "code", value: "x" }] }, {}] }]);
    expect(parseMarkdown("one\\\ntwo")).toMatchObject([{ children: [{ value: "one" }, { type: "break" }, { value: "two" }] }]);
    expect(tokens(parseMarkdown("one\ntwo"))).toEqual([{ type: "text", value: "one two" }]);
  });

  it("keeps as text what it does not draw", () => {
    for (const source of ["<img src=x>", "<b>raw</b> html", "<!-- note -->", "- [x] done", "a[^1] b", "[^1]: foo", "[^1]: two words", "a[^1]\n\n[^1]: foo"]) {
      const text = tokens(parseMarkdown(source)).map(({ value }) => value).join("");
      expect(text).toBe(source.replace(/^- |\n/g, ""));
    }
    expect(tokens(parseMarkdown("<div>\n**bold**\n</div>"))).toContainEqual({ type: "strong", value: "bold" });
  });

  it("makes the anchor of a title", () => {
    expect(headingSlug("Using the API (v2)!")).toBe("using-the-api-v2");
  });

  it("gives an image its address, or only its description", () => {
    expect(parseMarkdown("![logo](img/a.png \"T\")")).toMatchObject([{ children: [{ type: "image", url: "img/a.png", alt: "logo", title: "T", linked: false }] }]);
    expect(parseMarkdown("[![logo](a.png)](https://a.test)")).toMatchObject([{ children: [{ type: "link", children: [{ type: "image", linked: true }] }] }]);
    expect(tokens(parseMarkdown("![logo](data:image/svg+xml,x)"))).toEqual([{ type: "text", value: "logo" }]);
  });
});

describe("the links it accepts", () => {
  const linksOf = (source: string): string[] => {
    const links: string[] = [];
    const walk = (node: MarkdownNode): void => {
      if (node.type === "link" || node.type === "image") links.push(node.url);
      if ("children" in node) node.children.forEach(walk);
    };
    [...parseMarkdown(source), ...stream(source), ...stream(`${source}\n`)].forEach(walk);
    return links;
  };

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "&#106;avascript:alert(1)",
    "&#x6A;avascript:alert(1)",
    "javascript&colon;alert(1)",
    "java&Tab;script:alert(1)",
    "java&NewLine;script:alert(1)",
    "&#9;javascript:alert(1)",
    "javascript\\:alert(1)",
    "data:text/html,hello",
    "DATA:text/html;base64,AAAA",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "blob:https://a.test/x",
    "//evil.example",
    "&#47;/evil.example",
    "/\\\\evil.example",
    "\\\\\\\\evil.example",
    "https://\\\\evil.example",
    "https:evil.example",
  ])("draws no link for %j, in any form", (href) => {
    for (const source of [`[label](${href})`, `[label](<${href}>)`, `[label][r]\n\n[r]: <${href}>`, `![label](${href})`, `![label][r]\n\n[r]: <${href}>`]) {
      expect({ source, links: linksOf(source) }).toEqual({ source, links: [] });
      expect(parseMarkdown(source).map(markdownText).join("")).toBe("label");
    }
    expect(linksOf(`<${href}>`).filter((url) => !isSafeMarkdownHref(url))).toEqual([]);
  });

  it.each(["<javascript:alert(1)>", "<data:text/html,x>", "<vbscript:x>", "<xmpp:a@b.co>"])("draws no link for the bare address %j", (source) => {
    expect(linksOf(source)).toEqual([]);
  });

  it("reads a control character written as an entity as U+FFFD, which starts no scheme", () => {
    for (const code of ["&#0;", "&#1;", "&#x1f;", "&#127;"]) {
      const [url] = linksOf(`[label](${code}javascript:alert(1))`);
      expect(new URL(url, "https://a.test/").protocol).toBe("https:");
    }
  });

  it.each([
    ["https://example.com/a", "https://example.com/a"],
    ["http://example.com", "http://example.com"],
    ["mailto:user@example.com", "mailto:user@example.com"],
    ["/local", "/local"],
    ["./foo.md", "./foo.md"],
    ["../guide.md", "../guide.md"],
    ["docs/guide.md", "docs/guide.md"],
    ["#anchor", "#anchor"],
    ["https://a.test/?a=1&amp;b=2", "https://a.test/?a=1&b=2"],
  ])("draws a link for %j", (href, url) => {
    expect(tokens(parseMarkdown(`[label](${href})`))).toEqual([{ type: "link", value: "label", href: url }]);
  });

  it("keeps the unsafe one as text beside the safe ones", () => {
    expect(tokens(parseMarkdown("[ok](https://example.com) and [**bad**](javascript:alert) and [rel](./doc.md)"))).toEqual([
      { type: "link", value: "ok", href: "https://example.com" },
      { type: "text", value: " and " },
      { type: "strong", value: "bad" },
      { type: "text", value: " and " },
      { type: "link", value: "rel", href: "./doc.md" },
    ]);
  });
});

describe("a growing source", () => {
  it("shows no raw marker and no partial link at any prefix", () => {
    for (let end = 1; end <= SAMPLE.length; end += 1) {
      const prefix = SAMPLE.slice(0, end);
      const inline = tokens(stream(prefix));
      expect(inline.map(({ value }) => value).join(""), prefix).not.toMatch(/[*_[\]()]|https|(?<!`)`(?!`)/);
      for (const { href } of inline) if (href) expect(["https://a.test/path", "./docs", "https://b.test"]).toContain(href);
    }
  });

  it("gives the same blocks as the finished text once everything is closed", () => {
    expect(plain(stream(SAMPLE))).toEqual(plain(parseMarkdown(SAMPLE)));
  });

  it("formats open syntax while it grows and leaves it raw in the finished text", () => {
    expect(tokens(stream("say **bol"))).toEqual([
      { type: "text", value: "say " },
      { type: "strong", value: "bol" },
    ]);
    expect(tokens(parseMarkdown("say **bol"))).toEqual([{ type: "text", value: "say **bol" }]);
    expect(tokens(stream("**closed block\n\nnext"))[0].value).toBe("**closed block");
    expect(tokens(stream("**closed block\n\n"))[0].value).toBe("**closed block");
  });

  it.each([
    ["**bold", "**bold**"],
    ["**bold*", "**bold**"],
    ["a **", "a "],
    ["*it", "*it*"],
    ["(_it", "(_it_"],
    ["***both", "***both***"],
    ["~~gone", "~~gone~~"],
    ["~~gone~", "~~gone~~"],
    ["`a ** b", "`a ** b`"],
    ["``a ` b", "``a ` b``"],
    ["**see `x", "**see `x`**"],
    ["**see [", "**see**"],
    ["**[", ""],
    ["**a\\", "**a**"],
    ["see [do", "see do"],
    ["see [`do`", "see `do`"],
    ["see [**do", "see **do**"],
    ["see [docs]", "see docs"],
    ["see [docs](https://a.te", "see docs"],
    ["see [docs](https://a.test/x_(y)", "see docs"],
    ["see ![logo](https://a.te", "see logo"],
  ])("completes %j as %j", (open, completed) => {
    expect(completeMarkdown(open).source).toBe(completed);
  });

  it.each(["2 * 3", "2*3", "snake_case", "a ** b", "src/**/*.ts", "*.ts", "a [x] b", "`a*b` c", "**a** b", "[a](./b) c", "\\**a", "10~20"])(
    "leaves %j as it is",
    (text) => expect(completeMarkdown(text).source).toBe(text)
  );

  it.each([
    "x in [0, 1) then **bold** and `code` here",
    "in [0, 1) with **bold** and [docs](./d) end",
    "call _init with **care** and `x` now",
    "the ` key and **bold** text",
    "[0, 1) word `code` and [0, 1) arr[0",
  ])("keeps the formatting after a lone opener at every prefix of %j", (text) => {
    for (let end = 1; end <= text.length; end += 1) {
      const prefix = text.slice(0, end);
      const formatted = (blocks: readonly MarkdownNode[]) => tokens(blocks).filter(({ type }) => type !== "text" && type !== "em");
      expect(formatted(stream(prefix)), prefix).toEqual(expect.arrayContaining(formatted(parseMarkdown(prefix))));
    }
  });

  it("shows the label of an open link after a lone bracket", () => {
    for (const link of ["[docs", "[docs]", "[docs](./d"]) {
      expect(tokens(stream(`in [0, 1) with **bold** and ${link}`))).toEqual([
        { type: "text", value: "in [0, 1) with " },
        { type: "strong", value: "bold" },
        { type: "text", value: " and docs" },
      ]);
    }
  });

  it("keeps the open bold around closed syntax", () => {
    expect(tokens(stream("**see `x` and"))).toEqual([
      { type: "strong", value: "see " },
      { type: "strong code", value: "x" },
      { type: "strong", value: " and" },
    ]);
    expect(tokens(stream("**see [docs](./d) and")).map(({ type }) => type)).toEqual(["strong", "strong link", "strong"]);
  });

  it("links an address written alone only when it cannot grow any more", () => {
    for (const open of ["go https://a.te", "go https://a.test/x.", "**go https://a.test"]) {
      expect(tokens(stream(open)).some(({ href }) => href), open).toBe(false);
    }
    expect(tokens(stream("go https://a.test/x now"))[1]).toEqual({ type: "link", value: "https://a.test/x", href: "https://a.test/x" });
    expect(tokens(stream("go https://a.test/x "))[1].href).toBe("https://a.test/x");
  });

  it("does not turn a paragraph into a heading when a list or a rule starts under it", () => {
    for (const text of ["Here:\n-", "Here:\n- ", "Here:\n---", "> Here:\n> -", "- Here:\n  -"]) {
      expect(JSON.stringify(stream(text)), text).not.toContain('"heading"');
      expect(stream(text).map(markdownText).join("")).toBe("Here:");
    }
    expect(stream("Here:\n- a").map(({ type }) => type)).toEqual(["paragraph", "list"]);
    expect(stream("Title\n---\n")).toMatchObject([{ type: "heading", depth: 2 }]);
  });

  it("reads a source part by part as it reads it whole", () => {
    const fence = "before\n\n```js\nconst a = **b\n\n  c\n``\n```x\n````\n\nafter `x`\n\n~~~\nopen\n\n";
    const windows = "a\r\n\r\n```\r\nx\r\n\r\ny\r\n```\r\n\r\n- b\r\n- c\r\n";
    const lists = "intro\n- a\n- b **x**\n  - n\n- c\n\n- d\n\n  more\n- e\n\nend\n\n7. x\n8. y\n9. z\n10. w\n\n - i\n - j\n - k\n - l\n* o\n* p\n* q\n* r\n***\n";
    const tables = "| a | b |\n| - | :-: |\n| 1 | `x` |\n| 2 | [l](./d) |\n| 3 |\n| 4 | **y** |\n| 5 | z |\nafter\n\ntext\n\n```\ncode\n";
    for (const source of [SAMPLE, fence, windows, lists, tables, lists.replace(/\n/g, "\r\n"), "- a\n\n- b\n\n  c\n\ntext\n\n> q\n\n***\n\n1. x\n2. y\n"]) {
      for (const step of [1, 2, 7]) {
        const growing = new StreamingMarkdown();
        for (let end = step; end < source.length + step; end += step) {
          const prefix = source.slice(0, end);
          expect(plain(growing.update(prefix)), prefix).toEqual(plain(whole(prefix)));
        }
      }
    }
  });

  it("starts over when the text is replaced", () => {
    const growing = new StreamingMarkdown();
    growing.update("one\n\ntwo\n\nthree\n\nfour");
    expect(tokens(growing.update("other"))).toEqual([{ type: "text", value: "other" }]);
  });

  it("keeps the blocks that ended and reads only the last ones again", () => {
    const growing = new StreamingMarkdown();
    const long = Array.from({ length: 50 }, (_, index) => `Paragraph ${index} with **bold**.`).join("\n\n");
    const before = growing.update(long);
    const after = growing.update(`${long} And more.`);
    expect(after).toHaveLength(50);
    expect(before.slice(0, 48).every((block, index) => block === after[index])).toBe(true);
  });

  it.each([
    ["paragraphs", (size: number) => "Some **bold** and `code` with a [link](https://a.test/x).\n\n".repeat(size)],
    ["one list", (size: number) => "- item with **bold** and `code` here\n".repeat(size)],
    ["one table", (size: number) => `| a | b |\n| - | - |\n${"| **x** one | `y` two |\n".repeat(size)}`],
    ["an open fence", (size: number) => `\`\`\`js\n${"const answer = compute(1, 2, 3); // a line\n".repeat(size)}`],
  ])("takes a time that does not grow with the square of the answer: %s", (_name, make) => {
    const time = (size: number): number => {
      const source = make(size);
      const growing = new StreamingMarkdown();
      const start = performance.now();
      for (let end = 40; end <= source.length; end += 40) growing.update(source.slice(0, end));
      return performance.now() - start;
    };
    time(100);
    const small = Math.max(5, Math.min(time(100), time(100)));
    // Eight times the text: 64 times the work if it were read whole at each update.
    expect(time(800) / small).toBeLessThan(30);
  });
});

describe("hostile sources", () => {
  const depthOf = (node: MarkdownNode): number => ("children" in node ? 1 + Math.max(0, ...node.children.map(depthOf)) : 1);
  const SIZE = 20000;
  const SOURCES: [string, string][] = [
    ["quotes", ">".repeat(SIZE)],
    ["spaced quotes with text", `${"> ".repeat(SIZE)}end`],
    ["lists on one line", `${"- ".repeat(SIZE)}end`],
    ["numbered lists on one line", `${"1. ".repeat(SIZE)}end`],
    ["lists by indentation", Array.from({ length: 200 }, (_, index) => `${"  ".repeat(index)}- a`).join("\n")],
    ["a quote deeper on each line", Array.from({ length: 300 }, (_, index) => `${">".repeat(index + 1)} a\n`).join("\n")],
    ["brackets", "[".repeat(SIZE)],
    ["closed brackets", `${"[".repeat(SIZE)}a${"]".repeat(SIZE)}`],
    ["open links", "[a](".repeat(SIZE)],
    ["open images", "![".repeat(SIZE)],
    ["nested images", `${"![".repeat(SIZE)}a${"](b)".repeat(SIZE)}`],
    ["emphasis inside emphasis", `${"*a ".repeat(SIZE)}${"b* ".repeat(SIZE)}`],
    ["strong inside strong", `${"**a ".repeat(SIZE)}${"b** ".repeat(SIZE)}`],
    ["two kinds of emphasis", "*a _b ".repeat(SIZE)],
    ["one long run", `${"_".repeat(SIZE)}a${"_".repeat(SIZE)}`],
    ["strikethrough", "~~a ".repeat(SIZE)],
    ["backticks", Array.from({ length: 200 }, (_, index) => "`".repeat(index + 1)).join(" ")],
    ["tags", "<a ".repeat(SIZE)],
    ["entities", "&".repeat(SIZE)],
    ["addresses", "https://a.b/(".repeat(SIZE)],
    ["mails", "a@".repeat(SIZE)],
  ];

  it.each(SOURCES)("reads %s in a bounded time and depth", (_name, source) => {
    const start = performance.now();
    const blocks = [...parseMarkdown(source), ...stream(source)];
    expect(performance.now() - start).toBeLessThan(4000);
    expect(Math.max(...blocks.map(depthOf))).toBeLessThanOrEqual(MARKDOWN_MAX_DEPTH + 2);
  });

  it("draws what is too deep as its text", () => {
    const source = Array.from({ length: 60 }, (_, index) => `${"  ".repeat(index)}- level${index}`).join("\n");
    const [list] = parseMarkdown(source);
    expect(depthOf(list)).toBeLessThanOrEqual(MARKDOWN_MAX_DEPTH + 2);
    expect(markdownText(list)).toContain("level59");
    expect(tokens(parseMarkdown(`${"> ".repeat(100)}end`)).at(-1)!.value).toMatch(/end$/);
  });

  it("keeps a long rule and many bold cells", () => {
    expect(parseMarkdown("- ".repeat(200))).toMatchObject([{ type: "thematicBreak" }]);
    const table = `| a | b |\n| - | - |\n${"| **x** | *y* |\n".repeat(1500)}`;
    expect(tokens(parseMarkdown(table)).filter(({ type }) => type === "strong")).toHaveLength(1500);
  });
});
