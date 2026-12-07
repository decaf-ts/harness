/**
 * Verification tests for SAA-2799 — SAA-2695 Phase 6.10 (UI-10), composer
 * interactions.
 *
 * Scope (exit assertion 2, trigger half): the pure trigger detector/rewriter in
 * `composer-trigger.ts` — leading vs inline `/` and `@` tokens, the URL and
 * `//` carve-outs, email suppression, quoted `@` tokens, the claimed/frozen
 * availability tiers, span replacement, and caret restoration. No Angular.
 */
import {
  applyComposerTrigger,
  detectComposerTrigger,
  isExactComposerTrigger,
  type ComposerTriggerHit,
} from "../../../../src/client/app/pages/chat/composer/composer-trigger";

describe("detectComposerTrigger — slash commands", () => {
  it("detects a leading slash with an empty query", () => {
    expect(detectComposerTrigger("/", 1)).toEqual({
      trigger: "/",
      query: "",
      quoted: false,
      position: "leading",
      start: 0,
      end: 1,
    });
  });

  it("detects a leading slash with a query", () => {
    const hit = detectComposerTrigger("/model", 6);
    expect(hit).toMatchObject({
      trigger: "/",
      query: "model",
      quoted: false,
      position: "leading",
      start: 0,
      end: 6,
    });
  });

  it("detects an inline slash after a space", () => {
    const hit = detectComposerTrigger("hello /mo", 9);
    expect(hit).toMatchObject({
      trigger: "/",
      query: "mo",
      position: "inline",
      start: 6,
      end: 9,
    });
  });

  it("detects no slash once whitespace follows the query", () => {
    expect(detectComposerTrigger("/model gpt", 10)).toBeNull();
  });

  it("suppresses the slash inside an https:// style URL", () => {
    expect(detectComposerTrigger("https://example.com/", 20)).toBeNull();
    expect(detectComposerTrigger("see https://x", 12)).toBeNull();
  });

  it("suppresses the second slash of a // sequence after a word character", () => {
    expect(detectComposerTrigger("path//segment", 13)).toBeNull();
  });
});

describe("detectComposerTrigger — at references", () => {
  it("does not treat a plain email as an at-trigger", () => {
    expect(detectComposerTrigger("user@host", 9)).toBeNull();
    expect(detectComposerTrigger("mail me at user@host", 20)).toBeNull();
  });

  it("detects an at-trigger after a space", () => {
    const hit = detectComposerTrigger("hi @sr", 6);
    expect(hit).toMatchObject({
      trigger: "@",
      query: "sr",
      quoted: false,
      position: "inline",
      start: 3,
      end: 6,
    });
  });

  it("detects a leading at-trigger", () => {
    expect(detectComposerTrigger("@file", 5)).toMatchObject({
      trigger: "@",
      query: "file",
      position: "leading",
      start: 0,
      end: 5,
    });
  });

  it("keeps an open quoted at-token including its spaces", () => {
    const hit = detectComposerTrigger('@"src/a b', 9);
    expect(hit).toMatchObject({
      trigger: "@",
      query: "src/a b",
      quoted: true,
      position: "leading",
      start: 0,
      end: 9,
    });
  });

  it("closes the quoted token once the quote is typed", () => {
    expect(detectComposerTrigger('@"src/a b"', 10)).toBeNull();
  });

  it("rejects an at-trigger directly after a word character", () => {
    expect(detectComposerTrigger("foo@bar", 7)).toBeNull();
  });
});

describe("detectComposerTrigger — availability tiers", () => {
  it("claimed suppresses the slash but keeps the at-trigger", () => {
    expect(
      detectComposerTrigger("/help", 5, { tier: "claimed" })
    ).toBeNull();
    expect(detectComposerTrigger("@src", 4, { tier: "claimed" })).toMatchObject(
      { trigger: "@", query: "src" }
    );
  });

  it("frozen suppresses both triggers", () => {
    expect(detectComposerTrigger("/help", 5, { tier: "frozen" })).toBeNull();
    expect(detectComposerTrigger("@src", 4, { tier: "frozen" })).toBeNull();
  });

  it("plain is the default tier", () => {
    expect(detectComposerTrigger("/help", 5)).toMatchObject({ trigger: "/" });
  });
});

describe("applyComposerTrigger", () => {
  it("replaces the token span and restores the caret after the replacement", () => {
    const hit: Pick<ComposerTriggerHit, "start" | "end"> = { start: 0, end: 3 };
    expect(applyComposerTrigger("@sr", hit, "@src/index.ts ")).toEqual({
      value: "@src/index.ts ",
      caret: 14,
    });
  });

  it("replaces an inline token without disturbing the surrounding text", () => {
    const hit: Pick<ComposerTriggerHit, "start" | "end"> = { start: 3, end: 6 };
    expect(applyComposerTrigger("hi @sr there", hit, "@src ")).toEqual({
      value: "hi @src  there",
      caret: 8,
    });
  });

  it("clamps an out-of-range span to the draft bounds", () => {
    expect(
      applyComposerTrigger("abc", { start: 10, end: 20 }, "X")
    ).toEqual({ value: "abcX", caret: 4 });
  });

  it("clamps an inverted span to an empty insertion", () => {
    expect(
      applyComposerTrigger("abc", { start: 2, end: 1 }, "X")
    ).toEqual({ value: "abXc", caret: 3 });
  });
});

describe("isExactComposerTrigger", () => {
  it("is true only when the query equals the candidate name exactly", () => {
    const hit = detectComposerTrigger("@src", 4)!;
    expect(isExactComposerTrigger(hit, "src")).toBe(true);
    expect(isExactComposerTrigger(hit, "sr")).toBe(false);
    expect(isExactComposerTrigger(hit, "src/")).toBe(false);
  });
});
