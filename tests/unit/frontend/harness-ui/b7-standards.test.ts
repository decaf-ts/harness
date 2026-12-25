import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { baselineOf } from "./chat-moved-folders";
import { describe, it, expect } from "vitest";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B7_FOLDERS = [
  "plugins/chat/src/ui/components/composer",
  "src/ui/agent/components/chat-knowledge-base-selector",
  "plugins/chat/src/ui/components/message-actions",
  "plugins/chat/src/ui/components/model-selector",
  "plugins/chat/src/ui/components/skill-row",
  "plugins/chat/src/ui/components/slash-commands",
  "src/ui/agent/components/chat-visibility-selector",
];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const B7_STALE_SELECTOR_RE =
  /(?:dcf-)?(?:chat-composer(?:__|--)|chat-(?:knowledge-base|message-actions|model-selector|skill-row|slash-commands|visibility-selector)(?:__|--))/;

/**
 * Documented native leftovers: every B7 input, checkbox and label is a
 * `@decaf-ts/for-angular` component; `chat-composer` keeps only the native
 * `<form>` wrapper, which has no library equivalent. `chat-model-selector`
 * keeps native `<button>`s for its popover trigger and list rows, which need
 * listbox/option semantics the library button does not offer.
 */
const ALLOWED_NATIVE_LINES: Record<string, RegExp[]> = {
  "plugins/chat/src/ui/components/model-selector/model-selector.component.html": [
    /<button\b/,
  ],
};

/**
 * Documented inline-style exceptions. The composer mention highlight layer (owner decision
 * `aa24c441` / `cd7badc6`, see `plugins/chat/src/ui/components/composer/README.md`) follows the
 * textarea's inner width and scroll offset at runtime, so those two bindings are dynamic and
 * cannot be Tailwind classes. No other inline style is allowed in a B7 file.
 */
const ALLOWED_INLINE_STYLE_LINES: Record<string, RegExp[]> = {
  "plugins/chat/src/ui/components/composer/composer.component.html": [
    /^\s*\[style\.width\]="layerWidth\(\) !== null \? layerWidth\(\) \+ 'px' : null"\s*$/,
    /^\s*\[style\.transform\]="'translateY\(' \+ -layerScrollTop\(\) \+ 'px\)'"\s*$/,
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
  return B7_FOLDERS.flatMap((folder) => walk(folder));
}

function codeFiles(): string[] {
  return scopedFiles().filter((file) => /\.(ts|html|scss)$/.test(file));
}

function nativeLines(file: string, source: string): string[] {
  const allowed = ALLOWED_NATIVE_LINES[file] ?? [];
  return source
    .split("\n")
    .filter((line) => NATIVE_RE.test(line))
    .filter((line) => !allowed.some((pattern) => pattern.test(line)));
}

describe("batch B7 standards and native elements", () => {
  it("keeps a theme.ts in every B7 component folder", () => {
    for (const folder of B7_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B7 component", () => {
    const components = scopedFiles().filter(
      (file) => /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBe(7);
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

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B7 files", () => {
    for (const file of codeFiles()) {
      const source = read(file);
      expect({ file, bem: BEM_RE.test(source) }).toEqual({ file, bem: false });
      expect({ file, state: STATE_RE.test(source) }).toEqual({ file, state: false });
      expect({ file, prefix: PREFIX_RE.test(source) }).toEqual({ file, prefix: false });
      if (file.endsWith(".html")) {
        expect(source).not.toMatch(/(^|[^A-Za-z0-9_-])style\s*=/);
        const inlineStyles = source
          .split("\n")
          .filter((line) => /\[style\./.test(line))
          .filter(
            (line) =>
              !(ALLOWED_INLINE_STYLE_LINES[file] ?? []).some((pattern) => pattern.test(line))
          );
        expect({ file, inlineStyles }).toEqual({ file, inlineStyles: [] });
        expect({ file, native: nativeLines(file, source) }).toEqual({ file, native: [] });
      }
      if (file.endsWith("theme.ts")) {
        expect({ file, literal: /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\boklch\(/.test(source) }).toEqual({
          file,
          literal: false,
        });
        expect({ file, darkMedia: /prefers-color-scheme/.test(source) }).toEqual({ file, darkMedia: false });
      }
    }
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B7_FOLDERS) {
      const baseFiles = git(["ls-tree", "-r", "--name-only", BASE_COMMIT, "--", baselineOf(folder)])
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
    for (const folder of B7_FOLDERS) {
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
        expect(source).not.toMatch(/\bid="(?:dcf-|chat-|agent-)/);
        expect(source).not.toMatch(/\bfor="(?:dcf-|chat-|agent-)/);
      }
    }
  });

  it("labels every B7 control and keeps at most one aria-live attribute per element", () => {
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
      for (const tag of source.match(/<ngx-decaf-label\b[^>]*>/g) ?? []) {
        expect({ file, tag, linked: /\[for\]/.test(tag) }).toEqual({ file, tag, linked: true });
      }
      for (const tag of source.match(/<ngx-decaf-checkbox\b[^>]*>/g) ?? []) {
        expect({
          file,
          tag,
          named: /\[label\]|\[harnessInnerAria\]/.test(tag),
        }).toEqual({ file, tag, named: true });
      }
    }
  });

  it("keeps tests and component specs free of the removed B7 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b7-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/parity").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
      ...walk("src/ui").filter((file) => file.endsWith(".spec.ts")),
    ];
    for (const file of files) {
      expect({ file, stale: B7_STALE_SELECTOR_RE.exec(read(file))?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
