import {
  compileExcludedPatterns,
  excludedPatternProblem,
} from "../../../../plugins/files/src/shared/excluded-patterns";
import { describe, it, expect } from "vitest";

const hidden = (patterns: readonly unknown[], path: string): boolean =>
  compileExcludedPatterns(patterns)(path, path.split("/").pop() as string);

describe("excluded patterns", () => {
  it("C10 excluded patterns match names paths and suffixes", () => {
    expect(hidden(["*.log"], "a/b.log")).toBe(true);
    expect(hidden(["*.log"], "a/b.logs")).toBe(false);
    expect(hidden(["src/gen"], "src/gen")).toBe(true);
    expect(hidden(["src/gen"], "lib/gen")).toBe(false);
    expect(hidden(["**/tmp/x"], "a/tmp/x")).toBe(true);
    expect(hidden(["**/tmp/x"], "tmp/x")).toBe(true);
    expect(hidden(["**/tmp/x"], "a/tmp/y")).toBe(false);
    expect(hidden(["a?c"], "d/abc")).toBe(true);
    expect(hidden(["a?c"], "ac")).toBe(false);
    expect(hidden(["src/*"], "src/a/b")).toBe(false);
    expect(hidden(["src/**"], "src/a/b")).toBe(true);
    expect(hidden(["**"], "a")).toBe(false);
    expect(hidden(["a".repeat(257)], "a".repeat(257))).toBe(false);
    const many = Array.from({ length: 64 }, (_, i) => `n${i}`);
    expect(hidden([...many, "last"], "last")).toBe(false);
    expect(hidden([...many, "last"], "n63")).toBe(true);
    expect(excludedPatternProblem("a".repeat(257))).toBe("too-long");
    expect(excludedPatternProblem("?".repeat(9))).toBe("too-many-wildcards");
    expect(excludedPatternProblem(1)).toBe("type");
    expect(excludedPatternProblem("**/*.log")).toBeUndefined();

    const started = Date.now();
    expect(hidden(["a*a*a*a*a*a*a*a*b"], "a".repeat(255))).toBe(false);
    expect(Date.now() - started).toBeLessThan(100);
  });
});
