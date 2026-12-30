/**
 * @module tests/unit/frontend/harness-ui/select-state-focus-css.test
 * @description Guards the focus exclusion of the shared field rule for library selects whose
 * error/success class lives on the inner `role="combobox"` trigger.
 * @summary BUG-22-12-2026-28: the shared field rule repaints the box border on
 * `:focus-within`, and its state exclusion read only the box's own class. The library select
 * nests the state class (`border-error` / `border-success`) on the inner combobox, so focusing
 * an invalid select replaced the error border with the focus colour. The compiled focus
 * selector must not match a box that contains a state-styled combobox, while still matching a
 * plain select box and still excluding boxes that carry the state class themselves.
 */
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

function focusSelector(): string {
  const rule = [...compiledCss().matchAll(/([^{};]+)\{([^{}]*)\}/g)].find(
    ([, selector, body]) =>
      selector.includes(".dcf-searchbar-shell") &&
      body.includes("border-color: var(--dcf-harness-alias-border-focus)")
  );
  if (!rule) throw new Error("shared field focus rule not found");
  // Drop the focus pseudo-class gate so the static box/combobox structure can be matched.
  return rule[1].trim().replace(/:is\(:focus,\s*:focus-within\)/g, "");
}

function boxMatches(selector: string, boxClass: string, comboboxClass: string): boolean {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const box = dom.window.document.createElement("div");
  box.className = `relative z-20 w-full cursor-pointer min-h-9 rounded-[0.625rem] border border-gray-300 bg-white ${boxClass}`.trim();
  const combobox = dom.window.document.createElement("div");
  combobox.setAttribute("role", "combobox");
  combobox.className = `w-full border ${comboboxClass}`.trim();
  box.append(combobox);
  dom.window.document.body.append(box);
  return box.matches(selector);
}

describe("shared field rule focus exclusion for library selects", () => {
  it("still repaints a plain select box on focus", () => {
    const selector = focusSelector();
    expect(boxMatches(selector, "", "")).toBe(true);
  });

  it("does not repaint a box whose inner combobox carries the error or success state", () => {
    const selector = focusSelector();
    expect(boxMatches(selector, "", "border-error-500")).toBe(false);
    expect(boxMatches(selector, "", "border-success-500")).toBe(false);
  });

  it("keeps excluding boxes that carry the state class themselves", () => {
    const selector = focusSelector();
    expect(boxMatches(selector, "border-error", "")).toBe(false);
    expect(boxMatches(selector, "border-success", "")).toBe(false);
  });
});
