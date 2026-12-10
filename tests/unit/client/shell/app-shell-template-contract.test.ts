/**
 * Verification tests for SAA-3240 (M0d) — responsive shell + accessible names.
 *
 * The app shell is a standalone Angular component rendered only by the browser,
 * so the plain ts-jest runner cannot mount it. These tests pin the real template,
 * stylesheet, and the for-angular command-palette source (same `readFileSync`
 * pattern as `terminal-tabs-template-contract`) so an accessible-name, responsive
 * breakpoint, or palette-token regression fails deterministically. The actual
 * computed behaviour at each viewport is covered by
 * `tests/e2e/m0-shell-fixes.e2e.ts`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const HARNESS_ROOT = resolve(__dirname, "../../../../");
const FIXTURE_ROOT = resolve(HARNESS_ROOT, "tests/fixtures");

function read(relative: string): string {
  return readFileSync(resolve(HARNESS_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function readRepo(relative: string): string {
  return readFileSync(resolve(FIXTURE_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function tags(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((match) => match[0]);
}

const TEMPLATE = "src/client/app/shell/app-shell.component.html";
const STYLES = "src/client/app/shell/app-shell.component.scss";
const PALETTE =
  "for-angular/harness-ui/command-palette/harness-command-palette.component.ts";

describe("app shell responsive bottom nav template", () => {
  const html = read(TEMPLATE);

  it("renders a labelled bottom nav that always exists in the DOM", () => {
    const nav = tags(html, "nav").find((tag) => tag.includes("harness-bottom-nav"));
    expect(nav).toBeDefined();
    expect(nav).toContain("[attr.aria-label]");
    expect(nav).toContain("harness.nav.primary");
  });

  it("wires the primary destinations through routerLink, routerLinkActive, aria-current", () => {
    const links = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
      .map((match) => ({ attrs: match[1], inner: match[2] }))
      .filter((link) => link.attrs.includes("harness-bottom-nav__item"));

    expect(links).toHaveLength(4);
    for (const destination of ["/chat", "/settings", "/plugins", "/terminal"]) {
      const link = links.find((entry) => entry.attrs.includes(`routerLink="${destination}"`));
      expect(link).toBeDefined();
      expect(link!.attrs).toContain("routerLinkActive");
      expect(link!.attrs).toContain('ariaCurrentWhenActive="page"');
    }
  });

  it("exposes bottom-nav theme and language toggles with labels from the i18n keys", () => {
    const buttons = tags(html, "button");
    const theme = buttons.find((tag) => tag.includes('id="harness-bottom-theme-toggle"'));
    const language = buttons.find((tag) => tag.includes('id="harness-bottom-language-toggle"'));

    expect(theme).toBeDefined();
    expect(language).toBeDefined();
    expect(theme).toContain("cycleColorScheme()");
    expect(theme).toContain("harness.theme.");
    expect(theme).toContain("harness.theme.toggle");
    expect(language).toContain("toggleLanguage()");
    expect(html).toContain("harness.language.toggle");
  });
});

describe("app shell accessible names", () => {
  const html = read(TEMPLATE);

  it("classes the sidebar as the responsive nav target", () => {
    const sidebar = tags(html, "ngx-decaf-dsw-sidebar")[0];
    expect(sidebar).toBeDefined();
    expect(sidebar).toContain("harness-shell__nav");
  });

  it("includes the visible command text and key hint in the topbar command label", () => {
    const command = tags(html, "button").find((tag) => tag.includes("harness-topbar__command"));
    expect(command).toBeDefined();
    expect(command).toContain("[attr.aria-label]");
    expect(command).toContain("harness.command.triggerLabel");
    expect(command).toContain("commandKeyHint()");
    expect(command).toContain("harness.command.trigger");
    expect(html).toContain("harness-topbar__command-label");
  });

  it("includes the visible theme text in the sidebar theme toggle label", () => {
    const theme = tags(html, "button").find((tag) => tag.includes('id="harness-theme-toggle"'));
    expect(theme).toBeDefined();
    expect(theme).toContain("[attr.aria-label]");
    expect(theme).toContain("harness.theme.");
    expect(theme).toContain("colorScheme()");
    expect(theme).toContain("harness.theme.toggle");
  });
});

describe("app shell responsive stylesheet contract", () => {
  const styles = read(STYLES);

  it("hides the bottom nav above the mobile breakpoint by default", () => {
    expect(styles).toContain(".harness-bottom-nav { display: none; }");
  });

  it("uses the 768px breakpoint to hide the sidebar and show the bottom bar", () => {
    expect(styles).toContain("@media (max-width: 768px)");
    expect(styles).toContain(".harness-shell .harness-shell__nav { display: none; }");
    expect(styles).toContain(".harness-bottom-nav { display: flex;");
  });

  it("gives every bottom-nav item a focus-visible treatment", () => {
    expect(styles).toContain(".harness-bottom-nav__item:focus-visible");
  });
});

describe("command palette category contrast token", () => {
  const source = readRepo(PALETTE);

  it("uses the stronger secondary text token for the category", () => {
    const block = /\.harness-palette__category\s*\{([^}]*)\}/.exec(source);
    expect(block).not.toBeNull();
    expect(block![1]).toContain("--dcf-alias-text-secondary");
    expect(block![1]).not.toContain("--dcf-alias-text-tertiary");
  });
});
