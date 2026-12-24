import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = path.resolve(__dirname, "../../../..");
const MENU_REL = "src/ui/harness/styles/menu.css";
const VARS_REL = "src/ui/harness/styles/variables.css";
const TOKENS_REL = "src/ui/harness/styles/tokens.css";

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

const menuCss = read(MENU_REL);
const varsCss = read(VARS_REL);
const tokensCss = read(TOKENS_REL);

describe("harness menu overrides", () => {
  it("is imported by variables.css after tokens.css and after the for-angular sheets", () => {
    const tokensImport = varsCss.indexOf('@import "./tokens.css";');
    const menuImport = varsCss.indexOf('@import "./menu.css";');
    const forAngularImport = varsCss.indexOf("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");
    expect(tokensImport).toBeGreaterThanOrEqual(0);
    expect(menuImport).toBeGreaterThan(tokensImport);
    expect(tokensImport).toBeGreaterThan(forAngularImport);
  });

  it("uses no hex or rgb colour literals", () => {
    expect(menuCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(menuCss).not.toMatch(/\b(?:rgb|rgba|hsl|hsla)\s*\(/i);
  });

  it("uses prefers-color-scheme nowhere", () => {
    expect(menuCss.toLowerCase()).not.toContain("prefers-color-scheme");
  });

  it("does not name the reference repository or product", () => {
    const rejectedNames = [
      "YWdlbnQtb3JjaGVzdHJhdG9y",
      "b3JjaGVzdHJhdG9y",
    ].map((encoded) => Buffer.from(encoded, "base64").toString("utf8"));
    for (const name of rejectedNames) {
      expect(menuCss.toLowerCase()).not.toContain(name);
    }
  });

  it("documents its !important declarations and keeps them to the allowed width/height overrides", () => {
    const importantLines = menuCss
      .split("\n")
      .map((line) => line.trim())
      .filter(
        (line) =>
          line.includes("!important;") &&
          !line.startsWith("*") &&
          !line.startsWith("/*") &&
          !line.startsWith("//")
      );
    expect(importantLines.length).toBeGreaterThan(0);
    for (const line of importantLines) {
      expect(line).toMatch(/^\s*(?:width|height):\s*var\(--dcf-harness-[a-z0-9_-]+\)\s*!important;\s*$/);
    }
    expect(menuCss).toContain("!important justification:");
  });

  it("uses only var(--dcf-...) tokens defined in tokens.css or the for-angular sheets", () => {
    const forAngularSheets = [
      "node_modules/@decaf-ts/for-angular/assets/theme/variables.scss",
      "node_modules/@decaf-ts/for-angular/assets/main.no-core.scss",
      "node_modules/@decaf-ts/for-angular/assets/tailwind.theme.css",
      "node_modules/@decaf-ts/for-angular/assets/theme/overrides/ionic.scss",
    ].map(read);
    const defined = new Set<string>();
    for (const source of [tokensCss, ...forAngularSheets]) {
      for (const match of source.matchAll(/(--dcf-[a-z0-9_-]+)\s*:/gi)) {
        defined.add(match[1]);
      }
    }
    const used = Array.from(menuCss.matchAll(/var\(\s*(--dcf-[a-z0-9_-]+)/gi), (m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    const missing = Array.from(new Set(used)).filter((name) => !defined.has(name));
    expect(missing).toEqual([]);
  });

  it("scopes every selector under ngx-decaf-imenu", () => {
    const withoutComments = menuCss.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors: string[] = [];
    const clean = withoutComments.replace(/@media[^{]+\{/g, "");
    const blocks = clean.split("}");
    for (const block of blocks) {
      const open = block.lastIndexOf("{");
      if (open < 0) continue;
      const selectorList = block.slice(0, open).trim();
      if (!selectorList) continue;
      // split on top-level commas only: `:has(a, b)` keeps its inner comma
      for (const selector of selectorList.split(/,(?![^(]*\))/)) {
        selectors.push(selector.trim());
      }
    }
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      expect({
        selector,
        scoped:
          selector.startsWith("ngx-decaf-imenu") ||
          selector.startsWith("ion-split-pane:has(ngx-decaf-imenu"),
      }).toEqual({ selector, scoped: true });
    }
  });
});
