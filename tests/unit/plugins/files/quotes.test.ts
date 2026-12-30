import {
  linesOfSelection,
  quoteText,
  quoteWhere,
} from "../../../../plugins/files/src/shared/quotes";
import { describe, it, expect } from "vitest";

describe("composer quotes", () => {
  it("C78 a selection becomes a fenced block or its heading", () => {
    const lines = { start: 12, end: 15 };
    expect(quoteText("docs/a.md", lines, "x".repeat(500))).toBe(
      `\`\`\`docs/a.md:12-15\n${"x".repeat(500)}\n\`\`\``
    );
    expect(quoteText("docs/a.md", lines, "x".repeat(501))).toBe("docs/a.md:12-15");
    expect(quoteText("a.md", undefined, "y")).toBe("```a.md\ny\n```");
    expect(quoteWhere("docs/a.md", { start: 3, end: 3 })).toBe("a.md L3");
    expect(linesOfSelection("a\nbb\ncc\n", "bb\ncc\n")).toEqual({ start: 2, end: 3 });
    expect(linesOfSelection("a\na\n", "a")).toBeUndefined();
    expect(linesOfSelection("a", "z")).toBeUndefined();
  });
});
