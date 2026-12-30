import { describe, expect, it } from "vitest";
import { commentMessage } from "./git-panel";

describe("git panel helpers", () => {
  it("formats a file, a line and a line range comment for the conversation", () => {
    expect(commentMessage("src/a.ts", 13, "fix")).toBe("`src/a.ts` line 13: fix");
    expect(commentMessage("src/a.ts", 13, "fix", 13)).toBe("`src/a.ts` line 13: fix");
    expect(commentMessage("src/a.ts", 5, "fix", 9)).toBe("`src/a.ts` lines 5-9: fix");
    expect(commentMessage("src/a.ts", 9, "fix", 5)).toBe("`src/a.ts` lines 5-9: fix");
    expect(commentMessage("src/a.ts", undefined, "fix")).toBe("`src/a.ts`: fix");
  });
});
