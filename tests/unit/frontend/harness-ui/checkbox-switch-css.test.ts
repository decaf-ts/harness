import { execFileSync } from "node:child_process";
import * as path from "node:path";

/** Joins the declarations of every rule in `css` whose selector is exactly `selector`. */
function declarations(css: string, selector: string): string {
  const squash = (text: string) => text.replace(/["'\s]/g, "");
  return [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
    .filter(([, candidate]) => squash(candidate) === squash(selector))
    .map(([, , body]) => body)
    .join("");
}

describe("library overrides", () => {
  let css: string;

  beforeAll(() => {
    css = execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }).replace(/\/\*[\s\S]*?\*\//g, "");
  });

  it("sizes the library switch below the field height, from one rule", () => {
    const label = 'ngx-decaf-checkbox label:has(> input[role="switch"])';
    expect(declarations(css, label)).toMatch(/--dcf-control-height:\s*1\.5rem/);
  });

  it("does not clip inside the blank library cards", () => {
    expect(declarations(css, ".dcf-card.bg-transparent")).toMatch(/overflow:\s*visible/);
  });
});
