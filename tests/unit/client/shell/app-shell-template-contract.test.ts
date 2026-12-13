/**
 * Verification tests for the Phase-2 responsive shell contract.
 *
 * The app shell is a standalone Angular component rendered only by the browser,
 * so the plain ts-jest runner cannot mount it. These tests pin the real
 * template, stylesheet, shell wiring, and the for-angular command-palette source
 * (same `readFileSync` pattern as `terminal-tabs-template-contract`) so an
 * accessible-name, rail/plugin-gating, responsive-breakpoint, or palette-token
 * regression fails deterministically. The actual computed behaviour at each
 * viewport is covered by `tests/e2e/m0-shell-fixes.e2e.ts` and the Phase-2
 * plugin-matrix / screens Playwright suites.
 *
 * The shell was rebuilt from a bottom-nav layout onto the Phase-2 icon rail; the
 * contract below pins the rail (not the retired `.harness-bottom-nav`).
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
const COMPONENT = "src/client/app/shell/app-shell.component.ts";
const PALETTE =
  "for-angular/harness-ui/command-palette/harness-command-palette.component.ts";

describe("app shell icon rail template", () => {
  const html = read(TEMPLATE);

  it("renders the plugin-gated rail wired to the enabled-plugin item list", () => {
    const rail = tags(html, "ngx-decaf-harness-rail")[0];
    expect(rail).toBeDefined();
    expect(rail).toContain('[items]="railItems()"');
    expect(rail).toContain("[label]");
    expect(rail).toContain('(itemActivated)="onRailActivate($event)"');
  });

  it("keeps sessions and settings reachable from the rail chrome", () => {
    expect(tags(html, "a").some((tag) => tag.includes('routerLink="/chat"'))).toBe(true);
    expect(tags(html, "a").some((tag) => tag.includes('routerLink="/settings"'))).toBe(true);
  });

  it("exposes rail theme and language toggles with labels from the i18n keys", () => {
    const buttons = tags(html, "button");
    const theme = buttons.find((tag) => tag.includes('data-testid="theme-toggle"'));
    const language = buttons.find((tag) => tag.includes('id="harness-language-toggle"'));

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

  it("marks the context sidebar as the labelled responsive nav target", () => {
    const sidebar = tags(html, "aside").find((tag) =>
      tag.includes('data-testid="context-sidebar"')
    );
    expect(sidebar).toBeDefined();
    expect(sidebar).toContain("harness-context");
    expect(html).toContain("[sidebarLabel]=\"'harness.context.label' | translate\"");
  });

  it("exposes a focusable main landmark wired to the skip link", () => {
    expect(html).toContain('class="harness-skip-link"');
    expect(html).toContain('href="#harness-main"');
    const main = tags(html, "div").find((tag) => tag.includes('id="harness-main"'));
    expect(main).toBeDefined();
    expect(main).toContain('tabindex="-1"');
    expect(main).toContain('data-testid="harness-main"');
  });

  it("includes the visible command text and key hint in the topbar command label", () => {
    const command = tags(html, "button").find((tag) =>
      tag.includes('data-testid="command-palette-trigger"')
    );
    expect(command).toBeDefined();
    expect(command).toContain("[attr.aria-label]");
    expect(command).toContain("harness.command.triggerLabel");
    expect(command).toContain("commandKeyHint()");
    expect(command).toContain("harness.command.trigger");
    expect(html).toContain("harness-topbar__command-label");
  });

  it("gives the rail toggle and sidebar toggle labelled accessible names", () => {
    const theme = tags(html, "button").find((tag) =>
      tag.includes('data-testid="theme-toggle"')
    );
    const sidebar = tags(html, "button").find((tag) =>
      tag.includes('data-testid="sidebar-toggle"')
    );
    expect(theme).toBeDefined();
    expect(theme).toContain("[attr.aria-label]");
    expect(theme).toContain("harness.theme.");
    expect(sidebar).toBeDefined();
    expect(sidebar).toContain("[attr.aria-expanded]");
    expect(sidebar).toContain("harness.context.toggle");
  });
});

describe("app shell rail wiring", () => {
  const source = read(COMPONENT);

  it("derives the rail from the enabled plugin names through the shared builder", () => {
    expect(source).toContain("buildHarnessRailItems({");
    expect(source).toContain("enabledPlugins: this.enabledPluginNames()");
    expect(source).toContain("activeId: this.activeId()");
  });

  it("only advertises active plugins (disabled plugins are filtered out)", () => {
    expect(source).toContain('plugin.state === "active"');
    expect(source).toContain("activePlugin(");
  });

  it("routes rail activations through the router", () => {
    expect(source).toContain("onRailActivate(item: HarnessRailItem)");
    expect(source).toContain("this.router.navigateByUrl(route)");
  });
});

describe("app shell responsive stylesheet contract", () => {
  const styles = read(STYLES);

  it("lays the rail out as a vertical icon column by default", () => {
    expect(styles).toContain(".harness-railwrap { display: flex; flex-direction: column;");
  });

  it("uses the 768px breakpoint to flip the rail to a horizontal bar and hide the command label", () => {
    expect(styles).toContain("@media (max-width: 768px)");
    expect(styles).toContain(".harness-topbar__command-label { display: none; }");
    expect(styles).toContain(".harness-railwrap { flex-direction: row;");
  });

  it("gives every rail action a focus-visible treatment", () => {
    expect(styles).toContain(".harness-rail__brand:focus-visible");
    expect(styles).toContain(".harness-rail__action:focus-visible");
  });

  it("honours reduced-motion preferences", () => {
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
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
