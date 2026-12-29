import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { JSDOM } from "jsdom";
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

  it("leaves the border of a select to its own trigger", () => {
    const transparent = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
      .filter(
        ([, selector, body]) =>
          selector.includes("[role=combobox]") &&
          /(?:border|background)(?:-color)?:\s*transparent/.test(body)
      )
      .map(([, selector]) => selector.trim());
    expect(transparent).toEqual([]);

    const dom = new JSDOM("<!doctype html><html><body></body></html>");
    const trigger = dom.window.document.createElement("div");
    trigger.setAttribute("role", "combobox");
    trigger.className = "appearance-none border border-error-500";
    dom.window.document.body.append(trigger);

    const danger = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
      .filter(
        ([, selector, body]) =>
          selector.includes("border-error") &&
          body.includes("border-color: var(--dcf-harness-color-danger)")
      )
      .map(([, selector]) => selector.trim());
    expect(danger.some((selector) => trigger.matches(selector))).toBe(true);
  });
});
