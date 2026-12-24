import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { describe, it, expect, beforeAll } from "vitest";

describe("state border of library fields", () => {
  let css: string;

  beforeAll(() => {
    css = execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }).replace(/["']/g, "");
  });

  it.each([
    ["error", "danger"],
    ["success", "success"],
  ])("paints the %s border after the resting border", (state, token) => {
    const resting = css.search(/\.dcf-searchbar-shell \{[^}]*border-color: var\(--dcf-harness-color-border\)/);
    const stated = css.search(
      new RegExp(
        `\\.dcf-searchbar-shell:where\\(\\[class\\*=border-${state}\\]\\) \\{\\s*border-color: var\\(--dcf-harness-color-${token}\\)`
      )
    );
    expect(resting).toBeGreaterThan(-1);
    expect(stated).toBeGreaterThan(resting);
  });

  it("paints the box of an invalid select, whose own trigger border is transparent", () => {
    expect(css).toMatch(
      /:has\(\[role=combobox\]\[class\*=border-error\]\) \{\s*border-color: var\(--dcf-harness-color-danger\)/
    );
  });
});
