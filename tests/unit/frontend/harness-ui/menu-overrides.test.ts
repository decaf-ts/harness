import { readFileSync, readdirSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";

/** The look of the side menu is the library's: the harness only gives it colour tokens. */
const ROOT = path.resolve(__dirname, "../../../..");
const STYLES_REL = "plugins/core/src/ui/styles";

const read = (rel: string): string => readFileSync(path.join(ROOT, rel), "utf8");
const code = (css: string): string => css.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");

const sheets = [
  ...readdirSync(path.join(ROOT, STYLES_REL))
    .filter((name) => name.endsWith(".css"))
    .map((name) => `${STYLES_REL}/${name}`),
  "src/frontend/src/global.scss",
];

describe("side menu look", () => {
  it("has no menu stylesheet of its own", () => {
    expect(sheets).not.toContain(`${STYLES_REL}/menu.css`);
    expect(code(read(`${STYLES_REL}/variables.css`))).not.toContain("menu.css");
  });

  it("restyles no element of the library menu", () => {
    for (const sheet of sheets) {
      // The scrollbar skin of the application names the two menu scrollers only to leave them alone,
      // and the width handle stops the library menu easing while it is dragged.
      const css = code(read(sheet))
        .replace(/:where\(:not\(\.dcf-menu-nav, \.dcf-menu-footer\)\)/g, "")
        .replace(/\.dcf-menu-nav,\s*\.dcf-menu-footer\s*\{\s*scrollbar-color: auto;\s*\}/, "")
        .replace(/\.dcf-harness-sidebar-resizing ngx-decaf-imenu > ion-menu\s*\{\s*transition: none;\s*\}/, "");
      expect({ sheet, hit: css.match(/ngx-decaf-imenu|\.dcf-menu-[a-z-]+/)?.[0] }).toEqual({ sheet, hit: undefined });
    }
  });

  it("gives the menu its two colours by token", () => {
    const vars = code(read(`${STYLES_REL}/variables.css`));
    expect(vars).toContain("--dcf-menu-background: var(--dcf-harness-color-bg-sidebar);");
    expect(vars).toContain("--dcf-menu-text: var(--dcf-harness-color-menu-text, var(--dcf-harness-fg));");
  });

  it("draws every rail button of ours as a square and fills the open footer rows", () => {
    // `w-full` in a centred column resolves to the width of the glyph: a rail button takes its own size.
    const app = "src/frontend/src/app/components";
    const footer = read(`${app}/menu-footer/theme.ts`);
    const actions = read("plugins/workspaces/src/ui/components/actions/theme.ts");
    const square = /(?:size|w)-\(--dcf-control-height\)/;
    const slot = (source: string, name: string): string =>
      source.match(new RegExp(`\\b${name}:\\s*["']([^"']*)["']`))?.[1] ?? "";
    for (const classes of [
      slot(footer, "actionCollapsed"),
      slot(footer, "optionCollapsed"),
      slot(footer, "optionActiveCollapsed"),
      slot(actions, "actionRail"),
    ]) {
      expect(classes).toMatch(square);
      expect(classes).toContain("shrink-0");
      expect(classes).not.toContain("w-full");
    }
    // The language button is not `unstyled`: its own inline padding would squeeze the glyph in the square.
    expect(slot(footer, "icon")).toContain("p-0!");
    // The host of the library button is `inline-flex`: in a block wrapper it shrinks to its content.
    for (const name of ["flex", "w-full"]) {
      expect(slot(footer, "language")).toContain(`[&_ngx-decaf-button]:${name}`);
    }
    expect(slot(footer, "language")).toContain("[&_ngx-decaf-button>div]:w-full");
    expect(slot(footer, "actionHost")).toBe("[&>div]:w-full [&>div>button]:w-full");
    expect(slot(footer, "logoutHost")).toContain("[&>div]:w-full [&>div>button]:w-full");
    const template = read(`${app}/menu-footer/shell-menu-footer.component.html`);
    expect(template.match(/collapsed\(\) \? '' : theme\.actionHost/g)).toHaveLength(1);
    expect(template.match(/collapsed\(\) \? '' : theme\.logoutHost/g)).toHaveLength(1);
  });
});
