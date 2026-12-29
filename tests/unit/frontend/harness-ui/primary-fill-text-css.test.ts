import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { JSDOM } from "jsdom";
import { describe, it, expect } from "vitest";

function compiledCss(): string {
  return execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).replace(/\/\*[\s\S]*?\*\//g, "");
}

describe("text on the solid primary fill", () => {
  it("uses the primary contrast token instead of white", () => {
    const css = compiledCss();
    expect(css).toMatch(
      /\.text-white:is\(\.bg-primary-500, \.bg-primary-600\) \{\s*color: var\(--dcf-harness-color-primary-contrast\)/
    );
  });

  it("gives the tick of a ticked library checkbox the primary contrast token", () => {
    const css = compiledCss();
    const rule = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].find(
      ([, selector, body]) =>
        selector.includes("ngx-decaf-checkbox") &&
        body.includes("color: var(--dcf-harness-color-primary-contrast)")
    );
    expect(rule, "checkbox tick rule not found").toBeTruthy();
    const [, selector, body] = rule!;
    expect(body).toMatch(/color:\s*var\(--dcf-harness-color-primary-contrast\)/);

    const tickMatches = (inputClasses: string, checked: boolean, disabled = false): boolean => {
      const dom = new JSDOM("<!doctype html><html><body></body></html>");
      const host = dom.window.document.createElement("ngx-decaf-checkbox");
      const wrap = dom.window.document.createElement("div");
      const input = dom.window.document.createElement("input");
      input.type = "checkbox";
      input.className = inputClasses;
      input.checked = checked;
      input.disabled = disabled;
      const svg = dom.window.document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "absolute text-white");
      wrap.append(input, svg);
      host.append(wrap);
      dom.window.document.body.append(host);
      return svg.matches(selector.trim());
    };

    const primary = "border border-gray-500 checked:bg-primary-500 focus:ring-primary-500/20";

    let results: boolean[];
    try {
      results = [
        tickMatches(primary, true),
        tickMatches(`${primary} disabled:checked:bg-gray-500!`, true, true),
        tickMatches(primary, true, true),
        tickMatches("border border-gray-500 checked:bg-gray-800", true),
        tickMatches(primary, false),
      ];
    } catch {
      // jsdom refused the nested `:not`: assert the compiled selector text and its colour instead.
      expect(selector).toMatch(
        /ngx-decaf-checkbox\s+input\[type=checkbox\]\[class~="checked:bg-primary-500"\]:checked:not\(:disabled\[class~="disabled:checked:bg-gray-500!"\]\)\s*~\s*svg/
      );
      return;
    }

    expect(results, "ticked; disabled gray; disabled primary; gray box; unticked").toEqual([
      true,
      false,
      true,
      false,
      false,
    ]);
  });
});
