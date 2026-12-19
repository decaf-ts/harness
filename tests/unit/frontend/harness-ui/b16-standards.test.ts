import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B16_FOLDERS = [
  "src/ui/agent/components/chat-suggested-actions",
  "src/ui/agent/components/chat-suggestion-dialog",
  "src/ui/agent/components/chat-telemetry",
  "src/ui/agent/components/chat-thinking-message",
  "src/ui/agent/components/chat-tool",
  "src/ui/agent/components/chat-tool-tracker",
  "src/ui/agent/components/chat-tool-weather",
  "src/ui/agent/components/chat-workflow-status",
];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const B16_STALE_SELECTOR_RE =
  /(?:dcf-)?chat-(?:suggested-actions|suggestion-dialog|telemetry|thinking-message|tool-tracker|tool-weather|tool|workflow-status)(?:__|--)|\.chat-(?:suggested-actions|suggestion-dialog|telemetry|thinking-message|tool-tracker|tool-weather|tool|workflow-status)\b/;

/**
 * Documented native leftovers: none. Every B16 template uses library controls
 * or allowed structural markup (`section`, `header`, `footer`, `details`,
 * `summary`, `pre`, `blockquote`, `dl`/`dt`/`dd`, lists).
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
  return B16_FOLDERS.flatMap((folder) => walk(folder));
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

describe("batch B16 standards", () => {
  it("keeps a theme.ts in every B16 component folder", () => {
    for (const folder of B16_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B16 component", () => {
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

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B16 files", () => {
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
        expect({ file, textOpacity: /\bopacity-\d/.test(source) }).toEqual({
          file,
          textOpacity: false,
        });
      }
    }
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B16_FOLDERS) {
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
    for (const folder of B16_FOLDERS) {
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

  it("exposes structure through data-slot hooks, keeps one aria-live per element and moves geometry to ngStyle", () => {
    for (const folder of B16_FOLDERS) {
      for (const file of walk(folder).filter((candidate) => candidate.endsWith(".html"))) {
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
    const thinking = read(
      "src/ui/agent/components/chat-thinking-message/chat-thinking-message.component.html"
    );
    expect(thinking).toContain("[ngStyle]=");
    expect(thinking).toContain('data-animated');
    const tracker = read(
      "src/ui/agent/components/chat-tool-tracker/chat-tool-tracker.component.html"
    );
    expect(tracker).toContain("[ngStyle]=");
    expect(tracker).toContain('data-slot="progress"');
  });

  it("keeps the reviewed AA colour and outline decisions on the B16 themes", () => {
    const suggested = read("src/ui/agent/components/chat-suggested-actions/theme.ts");
    expect(suggested).toContain("root: 'dcf-chat-suggested-actions");
    expect(suggested).toContain("disabled:bg-neutral-100 disabled:text-neutral-600");
    expect(suggested).toContain("dark:disabled:bg-neutral-800 dark:disabled:text-neutral-300");
    const dialog = read("src/ui/agent/components/chat-suggestion-dialog/theme.ts");
    expect(dialog).toContain("bg-cyan-700");
    expect(dialog).toContain("dark:bg-cyan-400 dark:text-gray-950");
    expect(dialog).toContain("bg-gray-200 px-3 py-1 text-sm font-semibold text-gray-600");
    expect(dialog).toContain("dark:bg-gray-700 dark:text-gray-300");
    expect(dialog).toContain("text-gray-600 outline-none hover:bg-gray-100");
    expect(dialog).not.toContain("dark:hover:bg-teal-500");
    const telemetry = read("src/ui/agent/components/chat-telemetry/theme.ts");
    expect(telemetry).toContain("succeeded: 'text-success-700 dark:text-success-tint'");
    expect(telemetry).toContain("dark:focus-visible:outline-primary-300");
    const thinking = read("src/ui/agent/components/chat-thinking-message/theme.ts");
    expect(thinking).toContain("root: 'dcf-chat-thinking-message");
    expect(thinking).not.toContain("state:");
    const thinkingScss = read(
      "src/ui/agent/components/chat-thinking-message/chat-thinking-message.component.scss"
    );
    expect(thinkingScss).toContain("@keyframes dcf-thinking-pulse");
    expect(thinkingScss).toContain("prefers-reduced-motion");
    expect(thinkingScss).toContain("[data-animated='true'] [data-slot='line']");
    const tool = read("src/ui/agent/components/chat-tool/theme.ts");
    expect(tool).toContain("'output-available': 'text-success-700 dark:text-success-tint'");
    expect(tool).toContain("'output-denied': 'text-warning-800 dark:text-warning-tint'");
    expect(tool).toContain("dark:focus-visible:outline-primary-300");
    expect(tool).not.toContain("status--busy");
    const tracker = read("src/ui/agent/components/chat-tool-tracker/theme.ts");
    expect(tracker).toContain("text-success-700 dark:bg-success-500/[0.12] dark:text-success-tint");
    expect(tracker).toContain("dark:focus-visible:outline-primary-300");
    expect(tracker).not.toContain("statusClass");
    const weather = read("src/ui/agent/components/chat-tool-weather/theme.ts");
    expect(weather).toContain("border-danger bg-danger-tint/20 p-2 text-sm text-danger-shade dark:text-danger-tint");
    expect(weather).not.toContain("variant");
    expect(weather).not.toContain("state:");
    const workflow = read("src/ui/agent/components/chat-workflow-status/theme.ts");
    expect(workflow).toContain("bg-success-50");
    expect(workflow).toContain("dark:bg-success-500/10");
    expect(workflow).toContain("border-danger/20 bg-error-50");
    expect(workflow).toContain("dark:border-danger/40 dark:bg-danger/10");
    expect(workflow).toContain("bg-warning-50");
    expect(workflow).toContain("dark:bg-warning-500/10");
    expect(workflow).toContain("dark:focus-visible:outline-primary-300");
  });

  it("keeps AA-safe dark focus outlines and progress fills on the B16 themes", () => {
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
          expect({ file, literal, pseudo, missingDarkOutline: light && !dark }).toEqual({
            file,
            literal,
            pseudo,
            missingDarkOutline: false,
          });
        }
      }
    }
    const suggested = read("src/ui/agent/components/chat-suggested-actions/theme.ts");
    expect(suggested).toContain(
      "focus-visible:outline-primary-600 dark:focus-visible:outline-primary-300"
    );
    const tracker = read("src/ui/agent/components/chat-tool-tracker/theme.ts");
    expect(tracker).toContain("connectorFill: 'block h-full bg-primary-600 dark:bg-primary-200'");
    expect(tracker).toContain("progressFill: 'block h-full bg-primary-600 dark:bg-primary-200'");
  });

  it("keeps tests and component specs free of the removed B16 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b16-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/parity").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
      ...walk("src/ui").filter((file) => file.endsWith(".spec.ts")),
    ];
    for (const file of files) {
      const source = read(file);
      expect({ file, stale: B16_STALE_SELECTOR_RE.exec(source)?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
