// The published `@decaf-ts/for-angular/agent` bundle pulls the full Angular +
// Ionic runtime (and two decaf metadata registries) into a plain unit test run,
// so the pure module is pinned from the committed fixture instead.
import {
  hasReferenceTokens,
  parseReferenceTokens,
  referenceBasename,
} from "../../../fixtures/for-angular/agent/components/chat-reference-text/reference-tokens";
import { describe, it, expect } from "vitest";

function joinValues(text: string): string {
  return parseReferenceTokens(text)
    .map((token) => (token.kind === "text" ? token.value : token.raw))
    .join("");
}

describe("referenceBasename", () => {
  it("returns the final path segment", () => {
    expect(referenceBasename("index.ts")).toBe("index.ts");
    expect(referenceBasename("src/index.ts")).toBe("index.ts");
    expect(referenceBasename("a/b/c")).toBe("c");
    expect(referenceBasename("src/")).toBe("");
  });
});

describe("parseReferenceTokens file and folder references", () => {
  it("parses a @file token into a file chip labelled by its basename", () => {
    expect(parseReferenceTokens("@src/index.ts")).toEqual([
      {
        kind: "reference",
        reference: "file",
        value: "src/index.ts",
        label: "index.ts",
        raw: "@src/index.ts",
      },
    ]);
  });

  it("parses a trailing-slash @token into a folder chip", () => {
    expect(parseReferenceTokens("@src/")).toEqual([
      {
        kind: "reference",
        reference: "folder",
        value: "src",
        label: "src",
        raw: "@src/",
      },
    ]);
  });

  it("keeps trailing punctuation outside the chip", () => {
    const tokens = parseReferenceTokens("see @src/index.ts, then go");
    expect(tokens[0]).toEqual({ kind: "text", value: "see " });
    expect(tokens[1]).toMatchObject({
      kind: "reference",
      reference: "file",
      value: "src/index.ts",
      raw: "@src/index.ts",
    });
    expect(tokens[2]).toEqual({ kind: "text", value: ", then go" });
  });

  it("does not treat an email address as a reference", () => {
    expect(parseReferenceTokens("ping a@b.com about it")).toEqual([
      { kind: "text", value: "ping a@b.com about it" },
    ]);
    expect(hasReferenceTokens("a@b.com")).toBe(false);
  });

  it("does not treat a mid-path slash as a skill reference", () => {
    expect(parseReferenceTokens("open src/index.ts first")).toEqual([
      { kind: "text", value: "open src/index.ts first" },
    ]);
    expect(parseReferenceTokens("and/or")).toEqual([
      { kind: "text", value: "and/or" },
    ]);
    expect(hasReferenceTokens("src/index.ts")).toBe(false);
  });
});

describe("parseReferenceTokens skill references", () => {
  it("parses a /skill token at a word boundary into a skill chip", () => {
    expect(parseReferenceTokens("please /summarize this")).toEqual([
      { kind: "text", value: "please " },
      {
        kind: "reference",
        reference: "skill",
        value: "summarize",
        label: "/summarize",
        raw: "/summarize",
      },
      { kind: "text", value: " this" },
    ]);
  });

  it("parses a /skill token at the very start of the text", () => {
    expect(parseReferenceTokens("/summarize")[0]).toMatchObject({
      kind: "reference",
      reference: "skill",
      value: "summarize",
      raw: "/summarize",
    });
  });

  it("does not treat a URL path as a skill reference", () => {
    expect(hasReferenceTokens("visit https://example.com/x now")).toBe(false);
  });
});

describe("parseReferenceTokens ordering and whitespace", () => {
  const samples = [
    "open @src/index.ts and /summarize now",
    "  @a/b.ts   /c   @d/  ",
    "plain text only",
    "@start /skill @folder/ end",
    "prefix @file.ts\nnext line",
  ];

  it("reconstructs the original text, preserving order and whitespace", () => {
    for (const text of samples) {
      expect(joinValues(text)).toBe(text);
    }
  });

  it("emits text and reference tokens in source order", () => {
    const tokens = parseReferenceTokens("open @src/index.ts and /summarize now");
    expect(tokens.map((token) => (token.kind === "text" ? "text" : token.reference))).toEqual([
      "text",
      "file",
      "text",
      "skill",
      "text",
    ]);
  });

  it("returns no tokens for empty text", () => {
    expect(parseReferenceTokens("")).toEqual([]);
    expect(hasReferenceTokens("")).toBe(false);
  });
});

describe("hasReferenceTokens", () => {
  it("is true when at least one reference is present", () => {
    expect(hasReferenceTokens("@file.ts")).toBe(true);
    expect(hasReferenceTokens("open @folder/")).toBe(true);
    expect(hasReferenceTokens("/summarize it")).toBe(true);
  });

  it("is false for plain prose and non-reference @/ usages", () => {
    expect(hasReferenceTokens("just words")).toBe(false);
    expect(hasReferenceTokens("mail me at a@b.com")).toBe(false);
    expect(hasReferenceTokens("path/to/file.ts")).toBe(false);
  });
});
