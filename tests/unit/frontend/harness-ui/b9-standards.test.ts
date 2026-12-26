import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";
import { baselineOfCommit } from "./chat-moved-folders";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B9_FOLDERS = ["plugins/gen-ui/src/ui/components/node"];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const GENUI_HOOK_RE = /(?<![\w-])genui-[\w-]+/;
const B9_STALE_SELECTOR_RE =
  /\.genui-(?:node|text|card|row|grid|steps|keyvalue|timeline|quiz|submit|fallback|button|table|meter|ring|bars|donut|chart|legend|tabs|tree|diff|field|segmented|choices|copy|empty|hero|stat|progress|divider|avatar|spacer|arrow|icon|blocks|list|json|code|image|compare|media|carousel|entity|popover|accordion|breadcrumb|link|radio|checkbox|switch|slider|editor)(?=$|[\s'"`.,#:>+)])/;

/**
 * Documented native leftovers: the table node keeps its typed-cell table
 * native because its per-cell bar/ring/spark/index renderers and computed
 * totals do not fit the model-driven `ngx-decaf-table` without data-shape
 * work (flagged in the B9 report). It carries a sr-only caption and column
 * `scope` attributes.
 */
const ALLOWED_NATIVE_LINES: Record<string, RegExp[]> = {
  "plugins/gen-ui/src/ui/components/node/node.component.html": [
    /^\s*<table \[class\]="theme\.table"[^>]*>\s*$/,
  ],
};

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function walk(rel: string, out: string[] = []): string[] {
  const full = path.join(ROOT, rel);
  if (!existsSync(full)) return out;
  for (const name of readdirSync(full)) {
    const childRel = `${rel}/${name}`;
    const stat = statSync(path.join(ROOT, childRel));
    if (stat.isDirectory()) walk(childRel, out);
    else out.push(childRel);
  }
  return out;
}

function scopedFiles(): string[] {
  return B9_FOLDERS.flatMap((folder) => walk(folder));
}

function codeFiles(): string[] {
  return scopedFiles().filter((file) => /\.(ts|html|scss)$/.test(file) && !/\.(spec|stories)\.ts$/.test(file));
}

function nativeLines(file: string, source: string): string[] {
  const allowed = ALLOWED_NATIVE_LINES[file] ?? [];
  return source
    .split("\n")
    .filter((line) => NATIVE_RE.test(line))
    .filter((line) => !allowed.some((pattern) => pattern.test(line)));
}

describe("batch B9 standards and native elements", () => {
  it("keeps a theme.ts in every B9 component folder", () => {
    for (const folder of B9_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B9 component/page", () => {
    const components = scopedFiles().filter(
      (file) => /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBe(1);
    for (const file of components) {
      const source = read(file);
      expect(source).toContain("@Dynamic()");
      expect(source).toMatch(/selector:\s*['"]ngx-decaf-/);
      expect(source).toMatch(/templateUrl:\s*['"]/);
      expect(source).toMatch(/styleUrl:\s*['"]/);
      expect(source).not.toMatch(/\btemplate\s*:/);
      expect(source).not.toMatch(/\bstyles\s*:/);
      const templateUrl = /templateUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
      const styleUrl = /styleUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
      expect(templateUrl).toBeTruthy();
      expect(styleUrl).toBeTruthy();
      expect(existsSync(path.join(ROOT, path.dirname(file), templateUrl!))).toBe(true);
      expect(existsSync(path.join(ROOT, path.dirname(file), styleUrl!))).toBe(true);
    }
  });

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B9 files", () => {
    // The cross-entry `genui-visual-wiring.spec.ts` asserts gen-ui-visual/panel hooks owned by B17.
    for (const file of codeFiles()) {
      const source = read(file);
      expect({ file, bem: BEM_RE.test(source) }).toEqual({ file, bem: false });
      expect({ file, state: STATE_RE.test(source) }).toEqual({ file, state: false });
      expect({ file, prefix: PREFIX_RE.test(source) }).toEqual({ file, prefix: false });
      if (file.endsWith(".html")) {
        expect(source).not.toMatch(/(^|[^A-Za-z0-9_-])style\s*=/);
        expect(source).not.toContain("[style.");
        expect({ file, native: nativeLines(file, source) }).toEqual({ file, native: [] });
        for (const match of source.matchAll(/\bclass="([^"]*)"/g)) {
          expect({ file, classes: match[1], legacy: GENUI_HOOK_RE.test(match[1]) }).toEqual({
            file,
            classes: match[1],
            legacy: false,
          });
        }
      }
    }
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B9_FOLDERS) {
      const baseFiles = git(["ls-tree", "-r", "--name-only", BASE_COMMIT, "--", baselineOfCommit(git, BASE_COMMIT, "src/ui/gen-ui/components/genui-node")])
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
      expect(currentCount).toBeGreaterThanOrEqual(baseCount);
    }
  });

  it("derives every control id from the component uid instead of fixed ids", () => {
    for (const folder of B9_FOLDERS) {
      for (const file of walk(folder).filter(
        (candidate) => /\.(component|page)\.ts$/.test(candidate) && !candidate.endsWith(".spec.ts")
      )) {
        const source = read(file);
        expect(source).toMatch(/readonly uid = input\(/);
        expect(source).not.toMatch(/\bid="dcf-/);
        expect(source).not.toMatch(/controlId="dcf-/);
      }
      for (const file of walk(folder).filter((candidate) => candidate.endsWith(".html"))) {
        const source = read(file);
        expect(source).not.toMatch(/\bid="(?:dcf-|eval-|prompt-|harness-)/);
        expect(source).not.toMatch(/\bfor="(?:dcf-|eval-|prompt-|harness-)/);
      }
    }
  });

  it("names every B9 select and keeps at most one aria-live attribute per element", () => {
    for (const file of scopedFiles().filter((candidate) => candidate.endsWith(".html"))) {
      const source = read(file);
      for (const tag of source.match(/<[a-zA-Z][^>]*>/g) ?? []) {
        const live = tag.match(/\baria-live\s*=/g) ?? [];
        expect({ file, tag, duplicateLive: live.length > 1 }).toEqual({
          file,
          tag,
          duplicateLive: false,
        });
      }
      for (const tag of source.match(/<ngx-decaf-select\b[^>]*>/g) ?? []) {
        expect({
          file,
          tag,
          named: /\[label\]|\[placeholder\]|aria-label/.test(tag),
        }).toEqual({ file, tag, named: true });
      }
    }
  });

  it("keeps the steps row flex layout slot bound on every step item", () => {
    const theme = read("plugins/gen-ui/src/ui/components/node/theme.ts");
    expect(theme).toMatch(/readonly stepsItem: string;/);
    expect(theme).toMatch(/stepsItem:\s*'[^']*\bflex\b[^']*\bitems-start\b[^']*\bgap-2\b[^']*'/);
    const html = read("plugins/gen-ui/src/ui/components/node/node.component.html");
    expect(html).toMatch(/<li \[class\]="theme\.stepsItem" \[attr\.data-state\]=/);
  });

  it("keeps the authored date-picker default as the single-date fallback", () => {
    const html = read("plugins/gen-ui/src/ui/components/node/node.component.html");
    const single = /<ngx-decaf-input\b[^>]*data-testid="genui-date"[^>]*>/s.exec(html)?.[0] ?? "";
    expect(single).toContain('[value]="fieldValue(dateKey(node(), \'\')) || (n().value ?? \'\')"');
    expect(single).toContain("[name]=\"dateKey(node(), '')\"");
  });

  it("keeps the tinted-surface slots on AA-safe full-contrast ink", () => {
    const theme = read("plugins/gen-ui/src/ui/components/node/theme.ts");
    expect(theme).toMatch(/heroSubtitle:\s*'[^']*\btext-gray-600\b[^']*\bdark:text-gray-300\b[^']*'/);
    expect(theme).not.toMatch(/heroSubtitle:\s*'[^']*dark:text-gray-400\b/);
    expect(theme).toMatch(/blocksCellSub:\s*'text-xs'/);
    expect(theme).not.toMatch(/blocksCellSub:\s*'[^']*opacity-70/);
    expect(theme).not.toMatch(/iconTones:\s*\{[^}]*muted:\s*'text-gray-500/);
  });

  it("keeps tests free of the removed B9 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b9-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
    ];
    for (const file of files) {
      expect({ file, stale: B9_STALE_SELECTOR_RE.exec(read(file))?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
