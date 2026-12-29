import { describe, expect, it } from "vitest";
import { isProtected } from "../../../../src/backend/core/task/protectedBranches";

describe("the lists of protected branches", () => {
  it("a protected branch may be a pattern", () => {
    expect(isProtected("main", "main")).toBe(true);
    expect(isProtected("main", "main, master")).toBe(true);
    expect(isProtected("master", " main , master ")).toBe(true);
    expect(isProtected("release/1.0", "release/*")).toBe(true);
    expect(isProtected("release/a/b", "release/*")).toBe(true);
    expect(isProtected("release", "release/*")).toBe(false);
    expect(isProtected("axb", "a.b")).toBe(false);
    expect(isProtected("a.b", "a.b")).toBe(true);
    expect(isProtected("main", "")).toBe(false);
    expect(isProtected("main", " , ")).toBe(false);
    expect(isProtected("feature/x", "*")).toBe(true);
    expect(isProtected("main", undefined)).toBe(false);
  });
});
