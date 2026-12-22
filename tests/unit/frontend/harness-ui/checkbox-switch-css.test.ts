import { execFileSync } from "node:child_process";
import * as path from "node:path";

const INPUT = 'ngx-decaf-checkbox div > input[type="checkbox"]:not([role="switch"])';
const LABEL = 'ngx-decaf-checkbox label:has(> div > input[type="checkbox"]:not([role="switch"]))';

/** Joins the declarations of every rule in `css` whose selector is exactly `selector`. */
function declarations(css: string, selector: string): string {
  const squash = (text: string) => text.replace(/["'\s]/g, "");
  return [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
    .filter(([, candidate]) => squash(candidate) === squash(selector))
    .map(([, , body]) => body)
    .join("");
}

describe("library checkbox painted as a switch", () => {
  let base: string;
  let forced: string;

  beforeAll(() => {
    const css = execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }).replace(/\/\*[\s\S]*?\*\//g, "");
    const media = /@media \(forced-colors: active\) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
    forced = [...css.matchAll(media)].map(([, body]) => body).join("");
    base = css.replace(media, "");
  });

  it("draws the partial state as a centred bar, not as the on or off knob", () => {
    const knob = declarations(base, `${INPUT}:indeterminate::before`);
    expect(knob).toMatch(/height:\s*0?\.25rem/);
    expect(knob).toMatch(/left:\s*0?\.8125rem/);
    expect(knob).toMatch(/transform:\s*none/);
  });

  it("paints track and knob with system colours in forced-colors mode", () => {
    expect(declarations(forced, INPUT)).toMatch(/border:\s*1px solid ButtonText/i);
    expect(declarations(forced, `${INPUT}::before`)).toMatch(/background:\s*ButtonText/i);
    expect(declarations(forced, `${INPUT}:is(:checked, :indeterminate)`)).toMatch(/background:\s*Highlight/i);
    expect(declarations(forced, `${INPUT}:is(:checked, :indeterminate)::before`)).toMatch(/background:\s*HighlightText/i);
  });

  it("keeps the label text away from the switch", () => {
    expect(declarations(base, LABEL)).toMatch(/gap:\s*1rem/);
  });
});
