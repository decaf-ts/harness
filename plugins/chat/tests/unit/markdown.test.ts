import { describe, expect, it } from "vitest";
import {
  completeChatMarkdownInline,
  parseChatMarkdown,
  type ChatMarkdownBlock,
  type ChatMarkdownInline,
  type ChatMarkdownList,
} from "../../src/shared/markdown";

const ofList = (list: ChatMarkdownList): ChatMarkdownInline[] =>
  list.items.flatMap((item) => [...item.inline, ...item.children.flatMap(ofList)]);

function tokens(blocks: ChatMarkdownBlock[]): ChatMarkdownInline[] {
  return blocks.flatMap((block) => {
    if (block.type === "code" || block.type === "hr") return [];
    if (block.type === "list") return ofList(block);
    if (block.type === "table") return [...block.header.flat(), ...block.rows.flat(2)];
    return block.inline;
  });
}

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

describe("markdown of a growing answer", () => {
  it("shows no raw marker and no partial link at any prefix", () => {
    for (let end = 1; end <= SAMPLE.length; end += 1) {
      const prefix = SAMPLE.slice(0, end);
      const inline = tokens(parseChatMarkdown(prefix, true));
      expect(inline.map(({ value }) => value).join(""), prefix).not.toMatch(/[*_[\]()]|https|(?<!`)`(?!`)/);
      for (const token of inline) {
        if (token.type === "link") expect(["https://a.test/path", "./docs", "https://b.test"]).toContain(token.href);
      }
    }
  });

  it("gives the same blocks as the finished text once everything is closed", () => {
    expect(parseChatMarkdown(SAMPLE, true)).toEqual(parseChatMarkdown(SAMPLE));
  });

  it("formats open syntax while it grows and leaves it raw in the finished text", () => {
    expect(tokens(parseChatMarkdown("say **bol", true))).toEqual([
      { type: "text", value: "say " },
      { type: "strong", value: "bol" },
    ]);
    expect(tokens(parseChatMarkdown("say **bol"))).toEqual([{ type: "text", value: "say **bol" }]);
    expect(tokens(parseChatMarkdown("**closed block\n\nnext", true))[0].value).toBe("**closed block");
  });

  it.each([
    ["**bold", "**bold**"],
    ["**bold*", "**bold**"],
    ["a **", "a "],
    ["*it", "*it*"],
    ["(_it", "(_it_"],
    ["`a ** b", "`a ** b`"],
    ["see [do", "see [do]()"],
    ["see [`do`", "see [`do`]()"],
    ["see [docs]", "see [docs]()"],
    ["see [docs](https://a.te", "see [docs]()"],
  ])("completes %j as %j", (open, completed) => {
    expect(completeChatMarkdownInline(open)).toBe(completed);
  });

  it.each(["2 * 3", "2*3", "snake_case", "a ** b", "src/**/*.ts", "*.ts", "a [x] b", "`a*b` c", "**a** b", "[a](./b) c"])(
    "leaves %j as it is",
    (text) => expect(completeChatMarkdownInline(text)).toBe(text)
  );

  it.each([
    "x in [0, 1) then **bold** and `code` here",
    "in [0, 1) with **bold** and [docs](./d) end",
    "call _init with **care** and `x` now",
    "the ` key and **bold** text",
  ])("keeps the formatting after a lone opener at every prefix of %j", (text) => {
    for (let end = 1; end <= text.length; end += 1) {
      const prefix = text.slice(0, end);
      const formatted = (streaming: boolean) =>
        tokens(parseChatMarkdown(prefix, streaming)).filter(({ type }) => type !== "text" && type !== "em");
      expect(formatted(true), prefix).toEqual(expect.arrayContaining(formatted(false)));
    }
    expect(parseChatMarkdown(text, true)).toEqual(parseChatMarkdown(text));
  });

  it("shows the label of an open link after a lone bracket", () => {
    for (const link of ["[docs", "[docs]", "[docs](./d"]) {
      expect(tokens(parseChatMarkdown(`in [0, 1) with **bold** and ${link}`, true))).toEqual([
        { type: "text", value: "in [0, 1) with " },
        { type: "strong", value: "bold" },
        { type: "text", value: " and docs" },
      ]);
    }
  });

  it.each([
    ["**see `x` and", "see `x` and"],
    ["**see [docs](./d) and", "see [docs](./d) and"],
  ])("keeps the open bold of %j", (text, value) => {
    expect(tokens(parseChatMarkdown(text, true))).toEqual([{ type: "strong", value }]);
  });

  it("does not change the inside of an open fence", () => {
    const open = "```js\nconst a = **b";
    expect(parseChatMarkdown(open, true)).toEqual(parseChatMarkdown(open));
  });
});
