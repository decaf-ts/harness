/**
 * @module harness-chat/ui/helpers/draft-mentions.spec
 * @summary Draft mention scanning, deduplication and segment splitting.
 */
import { describe, expect, it } from "vitest";
import { draftSegments, knownPathMap, scanDraftMentions, uniqueDraftMentions } from "./draft-mentions";

const known = knownPathMap([
  { relative: "README.md", kind: "file" },
  { relative: "src/wiki", kind: "dir" },
]);

describe("draft mentions", () => {
  it("marks only known workspace paths and ignores unknown ones", () => {
    const mentions = scanDraftMentions("Explica @README.md e @missing.md e @src/wiki/", known);
    expect(mentions.map((mention) => [mention.relative, mention.kind, mention.raw])).toEqual([
      ["README.md", "file", "@README.md"],
      ["src/wiki", "dir", "@src/wiki/"],
    ]);
  });

  it("ignores a file token written with a folder trailing slash", () => {
    expect(scanDraftMentions("@README.md/", known)).toEqual([]);
  });

  it("keeps every occurrence for removal while the chip list deduplicates", () => {
    const mentions = scanDraftMentions("@README.md and @README.md again", known);
    expect(mentions).toHaveLength(2);
    expect(uniqueDraftMentions(mentions).map((mention) => mention.relative)).toEqual(["README.md"]);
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
    expect(segments.filter((segment) => segment.mention).map((segment) => segment.mention?.relative)).toEqual([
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
    expect(mentions.map((mention) => [mention.relative, mention.kind, mention.raw])).toEqual([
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
});
