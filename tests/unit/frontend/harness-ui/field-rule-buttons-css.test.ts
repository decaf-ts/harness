import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { JSDOM } from "jsdom";
import { describe, it, expect, beforeAll } from "vitest";

// Real class strings of the two screens that lost their fill: projects page primary/ghost
// buttons (plugins/projects/src/ui/components/harness-projects-page/theme.ts) and the library select box
// (`combo` + workspace picker theme.select, plugins/projects/src/ui/components/harness-workspace-picker/theme.ts).
const PRIMARY_BUTTON =
  "inline-flex min-h-9 cursor-pointer items-center justify-center rounded-[0.625rem] border border-primary-600 bg-primary-500 px-3 font-[inherit] text-white";
const GHOST_BUTTON =
  "inline-flex min-h-9 cursor-pointer items-center justify-center rounded-[0.625rem] border border-gray-200 bg-transparent px-3 font-[inherit] text-gray-900";
const SELECT_BOX =
  "relative z-20 w-full cursor-pointer min-h-9 w-full rounded-[0.625rem] border border-gray-300 bg-white px-2 py-1.5 font-[inherit] text-gray-900";

describe("shared field rule", () => {
  let selectors: string;

  beforeAll(() => {
    const css = execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }).replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].find(
      ([, selector, body]) =>
        selector.includes(".dcf-searchbar-shell") &&
        body.includes("background-color: var(--dcf-harness-color-bg-elevated)")
    );
    selectors = rule?.[1].trim() ?? "";
  });

  function matches(tag: string, className: string): boolean {
    const dom = new JSDOM("<!doctype html><html><body></body></html>");
    const element = dom.window.document.createElement(tag);
    element.className = className;
    return element.matches(selectors);
  }

  it("still paints the select box of a library select", () => {
    expect(selectors).toContain(".dcf-searchbar-shell");
    expect(matches("div", SELECT_BOX)).toBe(true);
  });

  it("still paints a real input field", () => {
    expect(matches("input", "border border-gray-300")).toBe(true);
  });

  it("does not paint buttons of the harness themes as fields", () => {
    expect(matches("button", PRIMARY_BUTTON)).toBe(false);
    expect(matches("button", GHOST_BUTTON)).toBe(false);
    expect(matches("a", PRIMARY_BUTTON)).toBe(false);
  });
});
