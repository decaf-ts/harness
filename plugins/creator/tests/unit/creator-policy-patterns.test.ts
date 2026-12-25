import { readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PROTECTED_PATH_PATTERNS } from "../../src/backend/console/policy.js";

const ROOT = resolve(__dirname, "../../../..");
const ROOTS = ["src", "plugins", "harness-plugin-sdk"];
const IGNORED = new Set([
  "node_modules",
  ".git",
  "dist",
  "lib",
  ".angular",
  "coverage",
]);

function collectFiles(directory: string, files: string[]): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (IGNORED.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) collectFiles(path, files);
    else files.push(relative(ROOT, path).replace(/\\/g, "/"));
  }
}

describe("creator protected path patterns", () => {
  it("every pattern matches at least one file of the repository", () => {
    const files: string[] = [];
    for (const root of ROOTS) collectFiles(join(ROOT, root), files);
    const unmatched = PROTECTED_PATH_PATTERNS.filter(
      (pattern) => !files.some((file) => pattern.test(file))
    ).map((pattern) => pattern.source);
    expect(unmatched).toEqual([]);
  });
});
