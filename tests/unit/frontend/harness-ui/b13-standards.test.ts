import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B13_FOLDERS = [
  "src/ui/agent/components/agent-chat",
  "src/ui/agent/components/chat-agent-step",
  "src/ui/agent/components/chat-approval",
  "src/ui/agent/components/chat-artifact-console",
  "src/ui/agent/components/chat-artifact-diff",
  "src/ui/agent/components/chat-artifact-skeleton",
  "src/ui/agent/components/chat-artifact-toolbar",
  "src/ui/agent/components/chat-artifact-version-footer",
];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const B13_STALE_SELECTOR_RE =
  /(?:dcf-agent-chat|dcf-chat-agent-step|dcf-chat-approval|dcf-agent-artifact-console|dcf-agent-artifact-diff|dcf-agent-artifact-skeleton|dcf-agent-artifact-toolbar|dcf-agent-artifact-version-footer)(?:__|--)/;

/**
 * Documented native leftovers: none. Every B13 template uses library controls
 * or allowed native exceptions (`details`/`summary`, `section`, `pre`).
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
  return B13_FOLDERS.flatMap((folder) => walk(folder));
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

describe("batch B13 standards", () => {
  it("keeps a theme.ts in every B13 component folder", () => {
    for (const folder of B13_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B13 component", () => {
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

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B13 files", () => {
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
    for (const folder of B13_FOLDERS) {
      const baseFiles = git(["ls-tree", "-r", "--name-only", BASE_COMMIT, "--", folder])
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
    for (const folder of B13_FOLDERS) {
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
    const agentChatTheme = read("src/ui/agent/components/agent-chat/theme.ts");
    expect(agentChatTheme).not.toMatch(/systemMessage:\s*'[^']*\bopacity-/);
    const consoleTheme = read("src/ui/agent/components/chat-artifact-console/theme.ts");
    expect(consoleTheme).not.toMatch(/level:\s*'[^']*\bopacity-/);
  });

  it("keeps dark accents on the AA-safe primary-300 step and variant slots non-duplicated", () => {
    for (const file of scopedFiles().filter((candidate) => candidate.endsWith("/theme.ts"))) {
      expect({ file, failing: /\bprimary-400\b/.test(read(file)) }).toEqual({ file, failing: false });
    }
    expect(read("src/ui/agent/components/chat-artifact-diff/theme.ts")).toContain(
      "dark:bg-primary-300 dark:text-gray-950"
    );
    expect(read("src/ui/agent/components/chat-artifact-toolbar/theme.ts")).toContain(
      "dark:border-primary-300"
    );
    expect(
      read("src/ui/agent/components/chat-artifact-console/theme.ts").match(/focus-visible:outline-primary-300/g) ?? []
    ).toHaveLength(2);
    const skeleton = read("src/ui/agent/components/chat-artifact-skeleton/theme.ts");
    expect(skeleton).toContain("full: 'flex min-h-48 gap-2");
    expect(skeleton).toContain("inline: 'flex gap-2'");
    expect(skeleton).toMatch(/variant:\s*\{\s*full: 'flex-col',\s*inline: 'items-center',?\s*\}/);
    expect(read("src/ui/agent/components/chat-artifact-skeleton/chat-artifact-skeleton.component.html")).toContain(
      'data-variant'
    );
    expect(read("src/ui/agent/components/chat-artifact-diff/theme.ts")).toMatch(
      /sideCell:\s*'grid min-h-6 grid-cols-/
    );
  });

  it("keeps tests and component specs free of the removed B13 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b13-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/parity").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
      ...walk("src/ui").filter((file) => file.endsWith(".spec.ts")),
    ];
    for (const file of files) {
      const source = read(file);
      expect({ file, stale: B13_STALE_SELECTOR_RE.exec(source)?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
