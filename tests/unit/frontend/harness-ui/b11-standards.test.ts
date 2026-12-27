import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";
import { baselineOfCommit } from "./chat-moved-folders";
import { uiFolders } from "../../../support/ui-folders";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B11_FOLDERS = [
  "src/ui/agent/components/agent-composer-shell",
  "src/ui/agent/components/agent-session-header",
  "src/ui/agent/components/agent-settings-drawer",
  "src/ui/agent/components/agent-sidebar",
];

const B11_BASE_FOLDERS: Record<string, string> = {
  "src/ui/agent/components/agent-composer-shell": "src/ui/agent/components/dsw-composer-shell",
  "src/ui/agent/components/agent-session-header": "src/ui/agent/components/dsw-session-header",
  "src/ui/agent/components/agent-settings-drawer": "src/ui/agent/components/dsw-settings-drawer",
  "src/ui/agent/components/agent-sidebar": "src/ui/agent/components/dsw-sidebar",
};

const B11_OLD_FOLDERS = Object.values(B11_BASE_FOLDERS);

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const OLD_IDENTIFIER_RE =
  /ngx-decaf-dsw-|DcfDsw|dswComposer|dswSessionHeader|dswSidebar|dcf-dsw-|dsw-settings-drawer-in|agent\.dsw/;
const STALE_HOOK_RE =
  /dcf-dsw-|dswComposer|dswSessionHeader|dswSidebar|ngx-decaf-dsw-|DcfDsw|dsw-settings-drawer-in|agent\.dsw/;

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function walk(rel: string, out: string[] = []): string[] {
  const full = path.join(ROOT, rel);
  if (!existsSync(full)) return out;
  const stat = statSync(full);
  if (stat.isFile()) {
    out.push(rel);
    return out;
  }
  for (const name of readdirSync(full)) {
    const childRel = `${rel}/${name}`;
    const childStat = statSync(path.join(ROOT, childRel));
    if (childStat.isDirectory()) walk(childRel, out);
    else out.push(childRel);
  }
  return out;
}

function scopedFiles(): string[] {
  return B11_FOLDERS.flatMap((folder) => walk(folder));
}

function codeFiles(): string[] {
  return scopedFiles().filter((file) => /\.(ts|html|scss)$/.test(file) && !file.endsWith(".spec.ts"));
}

function expectTokens(source: string, tokens: string[]): void {
  for (const token of tokens) {
    expect({ token, present: source.includes(token) }).toEqual({ token, present: true });
  }
}

describe("batch B11 rename and standards", () => {
  it("renames the four dsw shells to agent folders/files and leaves no dsw path or export", () => {
    for (const folder of B11_OLD_FOLDERS) {
      expect({ folder, exists: existsSync(path.join(ROOT, folder)) }).toEqual({ folder, exists: false });
    }
    for (const folder of B11_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
    for (const file of scopedFiles()) {
      expect({ file, dswPath: /dsw/i.test(path.basename(file)) }).toEqual({ file, dswPath: false });
    }
    const expected = [
      "agent-composer-shell/agent-composer-shell.component.ts",
      "agent-composer-shell/agent-composer-shell.component.html",
      "agent-composer-shell/agent-composer-shell.component.scss",
      "agent-composer-shell/agent-composer-shell.component.spec.ts",
      "agent-composer-shell/agent-composer-slot.directive.ts",
      "agent-composer-shell/README.md",
      "agent-composer-shell/theme.ts",
      "agent-session-header/agent-session-header.component.ts",
      "agent-session-header/agent-session-header.component.html",
      "agent-session-header/agent-session-header.component.scss",
      "agent-session-header/agent-session-header.component.spec.ts",
      "agent-session-header/README.md",
      "agent-session-header/theme.ts",
      "agent-settings-drawer/agent-settings-drawer.component.ts",
      "agent-settings-drawer/agent-settings-drawer.component.html",
      "agent-settings-drawer/agent-settings-drawer.component.scss",
      "agent-settings-drawer/agent-settings-drawer.component.spec.ts",
      "agent-settings-drawer/README.md",
      "agent-settings-drawer/theme.ts",
      "agent-sidebar/agent-sidebar.component.ts",
      "agent-sidebar/agent-sidebar.component.html",
      "agent-sidebar/agent-sidebar.component.scss",
      "agent-sidebar/agent-sidebar.component.spec.ts",
      "agent-sidebar/theme.ts",
    ];
    for (const rel of expected) {
      expect({ rel, exists: existsSync(path.join(ROOT, "src/ui/agent/components", rel)) }).toEqual({
        rel,
        exists: true,
      });
    }
    const index = read("src/ui/agent/index.ts");
    expect(index).not.toMatch(OLD_IDENTIFIER_RE);
    for (const rel of [
      "./components/agent-sidebar/agent-sidebar.component",
      "./components/agent-sidebar/theme",
      "./components/agent-settings-drawer/agent-settings-drawer.component",
      "./components/agent-settings-drawer/theme",
      "./components/agent-session-header/agent-session-header.component",
      "./components/agent-session-header/theme",
      "./components/agent-composer-shell/agent-composer-shell.component",
      "./components/agent-composer-shell/theme",
      "./components/agent-composer-shell/agent-composer-slot.directive",
    ]) {
      expect({ rel, exported: index.includes(`'${rel}'`) }).toEqual({ rel, exported: true });
    }
  });

  it("renames the i18n keys to agent.<family>.* in both catalogues and component defaults", () => {
    for (const locale of ["en", "pt"]) {
      const catalogue = JSON.parse(read(`src/frontend/src/assets/i18n/${locale}.json`)) as {
        agent: Record<string, unknown>;
      };
      expect(Object.keys(catalogue.agent)).not.toContain("dsw");
      for (const family of ["sidebar", "session", "composer", "settings"]) {
        expect({ locale, family, present: family in catalogue.agent }).toEqual({
          locale,
          family,
          present: true,
        });
      }
      expect(JSON.stringify(catalogue.agent)).not.toContain("agent.dsw");
      expect(JSON.stringify(catalogue.agent)).not.toMatch(OLD_IDENTIFIER_RE);
    }
    for (const file of codeFiles()) {
      expect({ file, oldIdentifier: OLD_IDENTIFIER_RE.exec(read(file))?.[0] ?? null }).toEqual({
        file,
        oldIdentifier: null,
      });
    }
    expect(read("src/ui/agent/components/agent-composer-shell/agent-composer-shell.component.ts")).toContain(
      "'agent.composer.permissions'"
    );
    expect(read("src/ui/agent/components/agent-session-header/agent-session-header.component.ts")).toContain(
      "'agent.session.menu'"
    );
    expect(read("src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts")).toContain(
      "'agent.settings.title'"
    );
    expect(read("src/ui/agent/components/agent-sidebar/agent-sidebar.component.ts")).toContain(
      "'agent.sidebar.newSession'"
    );
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B11 component", () => {
    const components = scopedFiles().filter(
      (file) => /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBe(4);
    for (const file of components) {
      const source = read(file);
      expect(source).toContain("@Dynamic()");
      expect(source).toMatch(/selector:\s*['"]ngx-decaf-agent-/);
      expect(source).toMatch(/templateUrl:\s*['"]/);
      expect(source).toMatch(/styleUrl:\s*['"]/);
      expect(source).not.toMatch(/\btemplate\s*:/);
      expect(source).not.toMatch(/\bstyles\s*:/);
      expect(source).toMatch(/readonly theme: IAgent\w+Theme = agent\w+Theme/);
      const templateUrl = /templateUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
      const styleUrl = /styleUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
      expect(templateUrl).toBeTruthy();
      expect(styleUrl).toBeTruthy();
      expect(existsSync(path.join(ROOT, path.dirname(file), templateUrl!))).toBe(true);
      expect(existsSync(path.join(ROOT, path.dirname(file), styleUrl!))).toBe(true);
    }
  });

  it("has zero BEM, state, legacy-prefix hooks, inline styles, native elements or colour literals in B11 files", () => {
    for (const file of codeFiles()) {
      const source = read(file);
      expect({ file, bem: BEM_RE.test(source) }).toEqual({ file, bem: false });
      expect({ file, state: STATE_RE.test(source) }).toEqual({ file, state: false });
      expect({ file, prefix: PREFIX_RE.test(source) }).toEqual({ file, prefix: false });
      if (file.endsWith(".html")) {
        expect(source).not.toMatch(/(^|[^A-Za-z0-9_-])style\s*=/);
        expect(source).not.toContain("[style.");
        expect({ file, native: NATIVE_RE.exec(source)?.[0] ?? null }).toEqual({ file, native: null });
        expect(source).toContain("data-slot=");
        for (const tag of source.match(/<[a-zA-Z][^>]*>/g) ?? []) {
          const live = tag.match(/\baria-live\s*=/g) ?? [];
          expect({ file, tag, duplicateLive: live.length > 1 }).toEqual({
            file,
            tag,
            duplicateLive: false,
          });
        }
      }
      if (file.endsWith("theme.ts")) {
        expect({ file, literal: /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\boklch\(/.test(source) }).toEqual({
          file,
          literal: false,
        });
        expect({ file, darkMedia: /prefers-color-scheme/.test(source) }).toEqual({
          file,
          darkMedia: false,
        });
        expect({ file, opacity: /\bopacity-\d/.test(source) }).toEqual({ file, opacity: false });
      }
    }
    expect(read("src/ui/agent/components/agent-composer-shell/agent-composer-shell.component.html")).toContain(
      "ngx-decaf-button"
    );
    expect(read("src/ui/agent/components/agent-session-header/agent-session-header.component.html")).toContain(
      "ngx-decaf-button"
    );
    expect(read("src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.html")).toContain(
      "ngx-decaf-button"
    );
    expect(read("src/ui/agent/components/agent-sidebar/agent-sidebar.component.html").match(/<ngx-decaf-button/g)?.length).toBe(3);
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B11_FOLDERS) {
      const baseFolder = B11_BASE_FOLDERS[folder];
      const baseFiles = git(["ls-tree", "-r", "--name-only", BASE_COMMIT, "--", baselineOfCommit(git, BASE_COMMIT, baseFolder)])
        .split("\n")
        .filter((file) => file && /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"));
      const baseCount = baseFiles.reduce((total, file) => {
        return total + (git(["show", `${BASE_COMMIT}:${file}`]).match(/data-testid/g)?.length ?? 0);
      }, 0);
      const currentFiles = walk(folder).filter(
        (file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts")
      );
      const currentCount = currentFiles.reduce((total, file) => {
        return total + (read(file).match(/data-testid/g)?.length ?? 0);
      }, 0);
      expect({ folder, atLeastBase: currentCount >= baseCount }).toEqual({ folder, atLeastBase: true });
    }
  });

  it("derives every control id from the component uid instead of fixed or sequence ids", () => {
    for (const folder of B11_FOLDERS) {
      for (const file of walk(folder).filter(
        (candidate) => /\.(component|page)\.ts$/.test(candidate) && !candidate.endsWith(".spec.ts")
      )) {
        const source = read(file);
        expect(source).toMatch(/readonly uid = input(?:<[^>]+>)?\(/);
        expect(source).not.toMatch(/\bid="dcf-/);
        expect(source).not.toMatch(/sidebarSequence/);
      }
      for (const file of walk(folder).filter((candidate) => candidate.endsWith(".html"))) {
        const source = read(file);
        expect(source).not.toMatch(/\bid="(?:dcf-|chat-|agent-|dsw-)/);
        expect(source).not.toMatch(/\bfor="(?:dcf-|chat-|agent-|dsw-)/);
      }
    }
    const sidebar = read("src/ui/agent/components/agent-sidebar/agent-sidebar.component.ts");
    expect(sidebar).toContain("readonly sidebarId = computed(() => `${this.uid()}-sidebar`)");
    expect(sidebar).toContain("readonly sessionsId = computed(() => `${this.sidebarId()}-sessions`)");
  });

  it("keeps the reviewed AA colour, focus and scss-exception decisions on B11", () => {
    for (const file of scopedFiles().filter((candidate) => candidate.endsWith("theme.ts"))) {
      const source = read(file);
      expect({ file, primary400: /primary-400/.test(source) }).toEqual({ file, primary400: false });
      expect({ file, errorText400: /dark:[^\s'"]*text-error-400/.test(source) }).toEqual({
        file,
        errorText400: false,
      });
      for (const literal of source.match(/'[^'\n]*'/g) ?? []) {
        for (const pseudo of ["focus-visible", "focus-within"]) {
          const light = new RegExp(`(?:^|\\s)${pseudo}:outline-[\\w\\[\\]./-]+`).test(literal);
          const dark = new RegExp(`dark:${pseudo}:outline-[\\w\\[\\]./-]+`).test(literal);
          expect({ file, literal, pseudo, missingDarkOutline: light && !dark && !literal.includes(`${pseudo}:outline-[var(`) }).toEqual({
            file,
            literal,
            pseudo,
            missingDarkOutline: false,
          });
        }
      }
    }
    const composer = read("src/ui/agent/components/agent-composer-shell/theme.ts");
    expectTokens(composer, [
      "border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)]",
      "focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
      "focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
    ]);
    const header = read("src/ui/agent/components/agent-session-header/theme.ts");
    expectTokens(header, [
      "running: 'h-2 w-2 rounded-full bg-[var(--dcf-harness-color-primary)]'",
      "done: 'h-2 w-2 rounded-full bg-[var(--dcf-harness-color-success)]'",
      "error: 'h-2 w-2 rounded-full bg-[var(--dcf-harness-color-danger)]'",
    ]);
    const drawer = read("src/ui/agent/components/agent-settings-drawer/theme.ts");
    expectTokens(drawer, [
      "motion-safe:animate-[agent-settings-drawer-in_200ms_ease-out_both]",
      "focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
    ]);
    const sidebar = read("src/ui/agent/components/agent-sidebar/theme.ts");
    expectTokens(sidebar, [
      "w-[var(--dcf-sidebar-width,260px)]",
      "w-[var(--dcf-sidebar-rail-width,56px)]",
      "active: 'bg-[var(--dcf-harness-color-success)]'",
      "disabled:bg-[var(--dcf-harness-interactive-active)] disabled:text-[var(--dcf-harness-fg-muted)]",
    ]);
    expect(sidebar).not.toContain("opacity-");
    const composerScss = read("src/ui/agent/components/agent-composer-shell/agent-composer-shell.component.scss");
    expectTokens(composerScss, [
      ".dcf-chat-composer",
      "[data-action='send'] button",
      ":host-context(.dcf-palette-dark)",
      "var(--color-primary-600)",
      "var(--color-primary-300)",
    ]);
    expect(composerScss).not.toContain(".chat-composer" + "__");
    expect(composerScss).not.toContain("::ng-deep .chat-composer ");
    const drawerScss = read("src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.scss");
    expect(drawerScss).toContain("@keyframes agent-settings-drawer-in");
    expect(drawerScss).not.toContain("dsw-settings-drawer-in");
    expect(read("src/ui/agent/components/agent-session-header/agent-session-header.component.scss")).not.toContain(
      "dcf-agent-session-header__"
    );
    expect(read("src/ui/agent/components/agent-sidebar/agent-sidebar.component.scss")).not.toContain(
      "dcf-agent-sidebar__"
    );
  });

  it("keeps tests and component specs free of removed B11 class hooks and old identifiers", () => {
    const self = "tests/unit/frontend/harness-ui/b11-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/parity").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
      ...uiFolders().flatMap((folder) => walk(folder)).filter((file) => file.endsWith(".spec.ts")),
      // The chat components left `src/ui/agent` for the chat plugin.
      ...["src/ui/agent", "plugins/chat/src"].flatMap((folder) => walk(folder)).filter((file) => file.endsWith(".ts") || file.endsWith(".html") || file.endsWith(".md") || file.endsWith(".scss")),
      ...walk("src/frontend/src/assets/i18n").filter((file) => file.endsWith(".json")),
    ];
    for (const file of files) {
      if (file === self) continue;
      const source = read(file);
      expect({ file, stale: STALE_HOOK_RE.exec(source)?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });

  it("reads the settings drawer close button host as an ElementRef so the focus effect resolves the inner button", () => {
    const drawer = read(
      "src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts"
    );
    const template = read(
      "src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.html"
    );
    expect(drawer).toContain("readonly closeButton = viewChild('closeButton', { read: ElementRef })");
    expect(drawer).not.toMatch(/viewChild<ElementRef<HTMLElement>>\(\s*['"]closeButton['"]\s*\)/);
    expect(template).toMatch(/<ngx-decaf-button[\s\S]*?#closeButton[\s\S]*?<\/ngx-decaf-button>/);
  });

  it("keeps the agent shell selectors referenced by styles and tests on the renamed names", () => {
    const variables = read("plugins/core/src/ui/styles/variables.css");
    expect(variables).toContain("ngx-decaf-agent-sidebar {");
    expect(variables).not.toContain("ngx-decaf-dsw-sidebar");
    expect(variables).not.toMatch(OLD_IDENTIFIER_RE);
    const tokensCss = read("tests/unit/frontend/harness-ui/tokens-css.test.ts");
    for (const folder of B11_FOLDERS) {
      expect({ folder, listed: tokensCss.includes(`"${folder}"`) }).toEqual({ folder, listed: true });
    }
    expect(tokensCss).not.toMatch(OLD_IDENTIFIER_RE);
    expect(read("src/ui/agent/README.md")).not.toMatch(OLD_IDENTIFIER_RE);
    expect(read("src/ui/agent/components/agent-chat/README.md")).not.toMatch(OLD_IDENTIFIER_RE);
  });
});
