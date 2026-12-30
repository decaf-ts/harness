import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { describe, it, expect, beforeAll } from "vitest";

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

  it("leaves the library checkbox its own corner", () => {
    expect(declarations(css, "input[type=checkbox]")).toMatch(/--radius-md:\s*0?\.375rem/);
  });

  it("does not clip inside the blank library cards", () => {
    expect(declarations(css, ".dcf-card.bg-transparent")).toMatch(/overflow:\s*visible/);
  });
});
