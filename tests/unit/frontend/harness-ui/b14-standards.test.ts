import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { baselineOfCommit } from "./chat-moved-folders";
import { describe, it, expect } from "vitest";
import { uiFolders } from "../../../support/ui-folders";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B14_FOLDERS = [
  "plugins/chat/src/ui/components/attachment-input",
  "plugins/core/src/ui/components/code-block",
  "plugins/chat/src/ui/components/conversation",
  "plugins/chat/src/ui/components/greeting",
  "src/ui/agent/components/chat-header",
  "src/ui/agent/components/chat-history",
  "src/ui/agent/components/chat-history-item",
  "plugins/chat/src/ui/components/icon",
];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const B14_STALE_SELECTOR_RE =
  /(?:chat-attachment-input|dcf-chat-attachment-input|dcf-chat-code-block|dcf-chat-conversation|dcf-chat-greeting|dcf-chat-header|dcf-chat-history-item|dcf-chat-history|dcf-chat-icon)(?:__|--)/;

/**
 * Documented native leftovers: none. Every B14 template uses library controls
 * or allowed native exceptions (`section`, `footer`, `pre`, `code`).
 */
const ALLOWED_NATIVE_LINES: Record<string, RegExp[]> = {};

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
  return B14_FOLDERS.flatMap((folder) => walk(folder));
}

function codeFiles(): string[] {
  return scopedFiles().filter((file) => /\.(ts|html|scss)$/.test(file) && !file.endsWith(".spec.ts"));
}

function nativeLines(file: string, source: string): string[] {
  const allowed = ALLOWED_NATIVE_LINES[file] ?? [];
  return source
    .split("\n")
    .filter((line) => NATIVE_RE.test(line))
    .filter((line) => !allowed.some((pattern) => pattern.test(line)));
}

describe("batch B14 standards", () => {
  it("keeps a theme.ts in every B14 component folder", () => {
    for (const folder of B14_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B14 component", () => {
    const components = scopedFiles().filter(
      (file) => /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBe(8);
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

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B14 files", () => {
    for (const file of codeFiles()) {
      const source = read(file);
      expect({ file, bem: BEM_RE.test(source) }).toEqual({ file, bem: false });
      expect({ file, state: STATE_RE.test(source) }).toEqual({ file, state: false });
      expect({ file, prefix: PREFIX_RE.test(source) }).toEqual({ file, prefix: false });
      if (file.endsWith(".html")) {
        expect(source).not.toMatch(/(^|[^A-Za-z0-9_-])style\s*=/);
        expect(source).not.toContain("[style.");
        expect({ file, native: nativeLines(file, source) }).toEqual({ file, native: [] });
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
      }
    }
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B14_FOLDERS) {
      const baseFiles = git(["ls-tree", "-r", "--name-only", BASE_COMMIT, "--", baselineOfCommit(git, BASE_COMMIT, folder)])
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
    for (const folder of B14_FOLDERS) {
      for (const file of walk(folder).filter(
        (candidate) => /\.(component|page)\.ts$/.test(candidate) && !candidate.endsWith(".spec.ts")
      )) {
        const source = read(file);
        expect(source).toMatch(/readonly uid = input(?:<[^>]+>)?\(/);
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

  it("keeps at most one aria-live attribute per element and no opacity utility on text slots", () => {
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
    }
    const attachmentInputTheme = read("plugins/chat/src/ui/components/attachment-input/theme.ts");
    expect(attachmentInputTheme).toMatch(/error:\s*'[^']*text-\[var\(--dcf-harness-color-text-danger\)\]/);
    const historyItemTheme = read("src/ui/agent/components/chat-history-item/theme.ts");
    expect(historyItemTheme).toMatch(/active:\s*'[^']*forced-colors:outline-1/);
  });

  it("keeps dark accents on the AA-safe primary-300 step and the attachment root positioned", () => {
    for (const file of scopedFiles().filter((candidate) => candidate.endsWith("/theme.ts"))) {
      expect({ file, failing: /\bprimary-400\b/.test(read(file)) }).toEqual({ file, failing: false });
    }
    expect(read("src/ui/agent/components/chat-history-item/theme.ts")).toContain(
      "border-[var(--dcf-harness-color-primary)]"
    );
    expect(read("plugins/chat/src/ui/components/greeting/theme.ts")).toContain(
      "border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)]"
    );
    const attachment = read("plugins/chat/src/ui/components/attachment-input/theme.ts");
    expect(attachment).toContain(
      "root: 'dcf-chat-attachment-input relative inline-flex items-center gap-2'"
    );
    expect(attachment).toContain("focus-visible:outline-[var(--dcf-harness-alias-border-focus)]");
    expect(attachment).not.toContain("focus-visible:ring-");
    expect(
      read("plugins/core/src/ui/components/code-block/theme.ts").match(/focus-visible:outline-\[var\(--dcf-harness-alias-border-focus\)\]/g) ?? []
    ).toHaveLength(2);
  });

  it("keeps tests and component specs free of the removed B14 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b14-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/parity").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
      ...uiFolders().flatMap((folder) => walk(folder)).filter((file) => file.endsWith(".spec.ts")),
    ];
    for (const file of files) {
      const source = read(file);
      expect({ file, stale: B14_STALE_SELECTOR_RE.exec(source)?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
