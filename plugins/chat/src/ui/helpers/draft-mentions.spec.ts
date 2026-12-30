/**
 * @module harness-chat/ui/helpers/draft-mentions.spec
 * @summary Draft mention scanning, deduplication and segment splitting.
 */
import { describe, expect, it } from "vitest";
import { draftSegments, knownPathMap, scanDraftMentions } from "./draft-mentions";

const known = knownPathMap([
  { relative: "README.md", kind: "file" },
  { relative: "src/wiki", kind: "dir" },
]);
const pathOf = (mention: { readonly kind: string; readonly relative?: string }): string =>
  mention.kind === "agent" ? "" : (mention.relative ?? "");

describe("draft mentions", () => {
  it("marks only known workspace paths and ignores unknown ones", () => {
    const mentions = scanDraftMentions("Explica @README.md e @missing.md e @src/wiki/", known);
    expect(mentions.map((mention) => [pathOf(mention), mention.kind, mention.raw])).toEqual([
      ["README.md", "file", "@README.md"],
      ["src/wiki", "dir", "@src/wiki/"],
    ]);
  });

  it("ignores a file token written with a folder trailing slash", () => {
    expect(scanDraftMentions("@README.md/", known)).toEqual([]);
  });

  it("splits the text into plain runs and known mention tokens", () => {
    const text = "Explica @README.md e @src/wiki/";
    const segments = draftSegments(text, scanDraftMentions(text, known));
    expect(segments.map((segment) => segment.text)).toEqual([
      "Explica ",
      "@README.md",
      " e ",
      "@src/wiki/",
    ]);
    expect(segments.filter((segment) => segment.mention).map((segment) => pathOf(segment.mention!))).toEqual([
      "README.md",
      "src/wiki",
    ]);
  });

  it("marks a quoted path with spaces and records its quoted raw token", () => {
    const spaces = knownPathMap([
      { relative: "my docs", kind: "dir" },
      { relative: "space file.md", kind: "file" },
    ]);
    const text = 'veja @"my docs/" e @"space file.md"';
    const mentions = scanDraftMentions(text, spaces);
    expect(mentions.map((mention) => [pathOf(mention), mention.kind, mention.raw])).toEqual([
      ["my docs", "dir", '@"my docs/"'],
      ["space file.md", "file", '@"space file.md"'],
    ]);
    expect(draftSegments(text, mentions).map((segment) => segment.text)).toEqual([
      "veja ",
      '@"my docs/"',
      " e ",
      '@"space file.md"',
    ]);
  });

  it("leaves a pasted mention with its marker as plain text", () => {
    expect(scanDraftMentions("@\u2060README.md", known)).toEqual([]);
  });

  it("marks a known agent token and leaves unknown and pasted ones plain", () => {
    const agents = new Map([
      ["reviewer", { callName: "reviewer", name: "Code Reviewer" }],
    ]);
    const text = "Ask @agent:reviewer and @agent:gone and @\u2060agent:reviewer";
    const mentions = scanDraftMentions(text, known, agents);
    expect(mentions).toHaveLength(1);
    expect(mentions[0]).toMatchObject({
      kind: "agent",
      callName: "reviewer",
      name: "Code Reviewer",
      raw: "@agent:reviewer",
    });
    expect(text.slice(mentions[0]!.start, mentions[0]!.end)).toBe("@agent:reviewer");
  });

  it("marks a known agent wherever the server calls it", () => {
    const agents = new Map([
      ["reviewer", { callName: "reviewer", name: "Code Reviewer" }],
    ]);
    const text = 'Ask (@agent:reviewer), "@agent:reviewer", **@agent:reviewer** and @agent:reviewer\'s notes';
    const mentions = scanDraftMentions(text, known, agents);
    expect(mentions.map((mention) => [mention.kind, mention.kind === "agent" ? mention.callName : "", text.slice(mention.start, mention.end)])).toEqual([
      ["agent", "reviewer", "@agent:reviewer"],
      ["agent", "reviewer", "@agent:reviewer"],
      ["agent", "reviewer", "@agent:reviewer"],
      ["agent", "reviewer", "@agent:reviewer"],
    ]);
    expect(draftSegments(text, mentions).map((segment) => segment.text).join("")).toBe(text);
  });

  it('prefers a known path that ends in punctuation and falls back without trailing punctuation', () => {
    const paths = knownPathMap([
      { relative: 'notes(1)', kind: 'file' },
      { relative: 'notes.md', kind: 'file' },
      { relative: 'a.ts', kind: 'file' },
      { relative: 'close]', kind: 'file' },
      { relative: 'brace}', kind: 'file' },
      { relative: 'bang!', kind: 'file' },
    ]);
    const text = 'see @notes(1) and @notes.md. and @a.ts, and @a.ts? and @close] and @brace} and @bang! now';
    const mentions = scanDraftMentions(text, paths);
    expect(mentions.map((mention) => [pathOf(mention), mention.raw, text.slice(mention.start, mention.end)])).toEqual([
      ['notes(1)', '@notes(1)', '@notes(1)'],
      ['notes.md', '@notes.md', '@notes.md'],
      ['a.ts', '@a.ts', '@a.ts'],
      ['a.ts', '@a.ts', '@a.ts'],
      ['close]', '@close]', '@close]'],
      ['brace}', '@brace}', '@brace}'],
      ['bang!', '@bang!', '@bang!'],
    ]);
    expect(draftSegments(text, mentions).map((segment) => segment.text).join('')).toBe(text);
  });

  it('resolves a quoted name that ends in punctuation and closes the quote', () => {
    const paths = knownPathMap([{ relative: 'notes(1)', kind: 'file' }]);
    const text = 'veja @"notes(1)" agora';
    expect(scanDraftMentions(text, paths).map((mention) => [pathOf(mention), mention.raw])).toEqual([
      ['notes(1)', '@"notes(1)"'],
    ]);
  });

  it('ignores a quoted spelling in the middle of a sentence and keeps the later mention', () => {
    const text = 'replace "@" with @README.md';
    expect(scanDraftMentions(text, known).map((mention) => [pathOf(mention), mention.raw])).toEqual([
      ['README.md', '@README.md'],
    ]);
  });
});
