import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { describe, it, expect } from "vitest";

describe("text on the solid primary fill", () => {
  it("uses the primary contrast token instead of white", () => {
    const css = execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    expect(css).toMatch(
      /\.text-white:is\(\.bg-primary-500, \.bg-primary-600\) \{\s*color: var\(--dcf-harness-color-primary-contrast\)/
    );
  });
});
