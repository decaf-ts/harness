import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { baselineOfCommit } from "./chat-moved-folders";
import { describe, it, expect } from "vitest";
import { uiFolders } from "../../../support/ui-folders";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B15_FOLDERS = [
  "plugins/chat/src/ui/components/message",
  "src/ui/agent/components/chat-message-editor",
  "src/ui/agent/components/chat-nested-agent",
  "src/ui/agent/components/chat-notification",
  "src/ui/agent/components/chat-progress",
  "plugins/chat/src/ui/components/reasoning",
  "plugins/chat/src/ui/components/reference-text",
  "src/ui/agent/components/chat-structured-object",
];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const B15_STALE_SELECTOR_RE =
  /(?:dcf-)?chat-(?:message(?:-editor)?|nested-agent|notification|progress|reasoning|reference-text|structured-object)(?:__|--)/;

/**
 * Documented native leftovers: none. The only non-library markup in the batch
 * is structural (`article`, `section`, `ul`, `details`/`summary`, `form`),
 * which the native-element inventory allows.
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
  return B15_FOLDERS.flatMap((folder) => walk(folder));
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

describe("batch B15 standards (agent chat message family)", () => {
  it("keeps a theme.ts in every B15 component folder", () => {
    for (const folder of B15_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B15 component", () => {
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

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B15 files", () => {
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
    for (const folder of B15_FOLDERS) {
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
    for (const folder of B15_FOLDERS) {
      for (const file of walk(folder).filter(
        (candidate) => /\.(component|page)\.ts$/.test(candidate) && !candidate.endsWith(".spec.ts")
      )) {
        const source = read(file);
        expect(source).toMatch(/readonly uid = input\(/);
        expect(source).toMatch(/readonly uid = input\(`dcf-[a-z-]+-\$\{generateRandomValue\(\)\}`\)/);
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

  it("exposes structure through data-slot hooks and keeps at most one aria-live attribute per element", () => {
    for (const folder of B15_FOLDERS) {
      const templates = walk(folder).filter((candidate) => candidate.endsWith(".html"));
      for (const file of templates) {
        const source = read(file);
        expect({ file, hasSlot: source.includes("data-slot=") }).toEqual({ file, hasSlot: true });
        for (const tag of source.match(/<[a-zA-Z][^>]*>/g) ?? []) {
          const live = tag.match(/\baria-live\s*=/g) ?? [];
          expect({ file, tag, duplicateLive: live.length > 1 }).toEqual({
            file,
            tag,
            duplicateLive: false,
          });
        }
      }
    }
    const editor = read("src/ui/agent/components/chat-message-editor/chat-message-editor.component.html");
    expect(editor).toContain('data-action="save"');
    expect(editor).toContain('data-action="cancel"');
    const structured = read("src/ui/agent/components/chat-structured-object/chat-structured-object.component.html");
    expect(structured).toContain("[ngStyle]=");
    const progress = read("src/ui/agent/components/chat-progress/chat-progress.component.html");
    expect(progress).toContain("[ngStyle]=");
  });

  it("keeps the reviewed AA colour decisions on the B15 themes", () => {
    const message = read("plugins/chat/src/ui/components/message/theme.ts");
    expect(message).toContain("text-[var(--dcf-harness-fg-muted)]");
    expect(message).toContain("text-[var(--dcf-harness-fg-muted)]");
    expect(message).toContain("toolSummary");
    expect(message).toContain("focus-visible:outline-[var(--dcf-harness-alias-border-focus)]");
    expect(message).toMatch(/pending:\s*'border-dashed'/);
    expect(message).not.toMatch(/opacity-\d/);
    expect(message).toContain("succeeded: 'text-[var(--dcf-harness-color-text-success)]'");
    expect(message).toContain("failed: 'text-[var(--dcf-harness-color-text-danger)]'");
    const nested = read("src/ui/agent/components/chat-nested-agent/theme.ts");
    expect(nested).toContain("border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)]");
    const progress = read("src/ui/agent/components/chat-progress/theme.ts");
    expect(progress).toContain("border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)]");
    expect(progress).toContain("bg-[var(--dcf-harness-color-primary)]");
    expect(progress).toContain("bg-[var(--dcf-harness-bg-2)]");
    expect(progress).toContain("bg-[var(--dcf-harness-color-success)]");
    expect(progress).toContain("bg-[var(--dcf-harness-color-success)]");
    const notification = read("src/ui/agent/components/chat-notification/theme.ts");
    expect(notification).toContain("border-[var(--dcf-harness-color-danger)]");
    const reasoning = read("plugins/chat/src/ui/components/reasoning/theme.ts");
    expect(reasoning).toContain("text-[var(--dcf-harness-fg-muted)]");
    expect(reasoning).toContain("text-[var(--dcf-harness-color-text-success)]");
    expect(reasoning).toContain("border-[var(--dcf-harness-color-border)] pl-3");
    expect(reasoning).toContain("focus-visible:outline-[var(--dcf-harness-alias-border-focus)]");
    const reference = read("plugins/chat/src/ui/components/reference-text/theme.ts");
    expect(reference).toContain("border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)]");
    expect(reference).toContain("text-[var(--dcf-harness-color-brand-primary-shade)]");
  });

  it("keeps dark primary accents on the AA-safe primary-300 step across every B15 theme", () => {
    for (const file of scopedFiles().filter((candidate) => candidate.endsWith("/theme.ts"))) {
      expect({ file, failing: /dark:(?:text|border|bg)-primary-400/.test(read(file)) }).toEqual({
        file,
        failing: false,
      });
    }
    const structured = read(
      "src/ui/agent/components/chat-structured-object/theme.ts"
    );
    expect(structured).toContain(
      "emptyIcon: 'shrink-0 text-[var(--dcf-harness-fg)]'"
    );
    expect(structured).toContain(
      "border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)]"
    );
  });

  it("keeps tests and component specs free of the removed B15 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b15-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/parity").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
      ...uiFolders().flatMap((folder) => walk(folder)).filter((file) => file.endsWith(".spec.ts")),
    ];
    for (const file of files) {
      const source = read(file);
      expect({ file, stale: B15_STALE_SELECTOR_RE.exec(source)?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
