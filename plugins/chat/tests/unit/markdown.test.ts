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
    ["see [docs]", "see [docs]()"],
    ["see [docs](https://a.te", "see [docs]()"],
  ])("completes %j as %j", (open, completed) => {
    expect(completeChatMarkdownInline(open)).toBe(completed);
  });

  it.each(["2 * 3", "2*3", "snake_case", "a ** b", "src/**/*.ts", "*.ts", "a [x] b", "`a*b` c", "**a** b", "[a](./b) c"])(
    "leaves %j as it is",
    (text) => expect(completeChatMarkdownInline(text)).toBe(text)
  );

  it("does not change the inside of an open fence", () => {
    const open = "```js\nconst a = **b";
    expect(parseChatMarkdown(open, true)).toEqual(parseChatMarkdown(open));
  });
});
