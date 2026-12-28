/**
 * @module harness-agents/ui/helpers/values/spec
 * @summary The one helper of readable reasons and numbers: no-answer texts translated, every reason
 * one sentence, and whole numbers with a floor.
 */
import { describe, expect, it } from "vitest";
import { numberOf, reasonOf, sentence, textOf } from "./values";

const translate = {
  instant: (key: string) => (key === "settings.failure.offline" ? "O servidor não respondeu." : key),
};

describe("agents values helpers", () => {
  it("S5 translates the browser no-answer texts and ends every reason with one full stop", () => {
    expect(reasonOf(new TypeError("Failed to fetch"), translate)).toBe("O servidor não respondeu.");
    expect(reasonOf(new Error("Load failed"), translate)).toBe("O servidor não respondeu.");
    expect(reasonOf(new Error("[StudioError][400] maxTokens must be at least 1"), translate)).toBe(
      "maxTokens must be at least 1"
    );
    expect(sentence("maxTokens must be at least 1")).toBe("maxTokens must be at least 1.");
    expect(sentence("Already ends.")).toBe("Already ends.");
    expect(sentence("")).toBe("");
  });

  it("reads text and whole numbers with a floor", () => {
    expect(textOf({ value: "x" })).toBe("x");
    expect(textOf(null)).toBe("");
    expect(numberOf({ value: "0" }, 3)).toBe(3);
    expect(numberOf({ value: "5" }, 3)).toBe(5);
    expect(numberOf("12.9", 3)).toBe(12);
  });
});
