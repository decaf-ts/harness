import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { describe, it, expect, beforeAll } from "vitest";

const CARD = "[class~=bg-white][class~=border]:not(input, textarea, select, button, .dcf-searchbar-shell)";
const NEUTRAL = "[class~=border-gray-200]";

describe("coloured borders under the shared neutral border rules", () => {
  let css: string;

  beforeAll(() => {
    css = execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }).replace(/["']/g, "");
  });

  /** Position of the first rule whose selector list holds `selector` and whose body holds `declaration`. */
  function ruleIndex(selector: string, declaration: string): number {
    return [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].find(
      ([, selectors, body]) =>
        selectors.split(/,\s*\n\s*/).some((item) => item.trim() === selector) && body.includes(declaration)
    )?.index ?? -1;
  }

  it.each(["error", "success", "warning", "primary"])("keeps the %s border of a card", (tone) => {
    const neutral = ruleIndex(CARD, "border-color: var(--dcf-harness-color-border)");
    expect(neutral).toBeGreaterThan(-1);
    expect(ruleIndex(`${CARD}:where([class*= border-${tone}-])`, "border-color: revert-layer")).toBeGreaterThan(neutral);
  });

  it("keeps the coloured side of an element with a neutral border", () => {
    const neutral = ruleIndex(NEUTRAL, "border-color: var(--dcf-harness-color-border)");
    expect(neutral).toBeGreaterThan(-1);
    expect(ruleIndex(`${NEUTRAL}:where([class*= border-l-success-])`, "border-left-color: revert-layer")).toBeGreaterThan(neutral);
  });
});
