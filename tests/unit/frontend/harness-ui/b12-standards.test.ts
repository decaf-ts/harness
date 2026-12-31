import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";
import { baselineOfCommit } from "./chat-moved-folders";
import { uiFolders } from "../../../support/ui-folders";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B12_FOLDERS = [
  "plugins/core/src/ui/components/run-graph-mini",
  "plugins/memory/src/ui/components/harness-memory-skills",
  "plugins/workspaces/src/ui/components/harness-workspaces-list",
];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const B12_STALE_SELECTOR_RE =
  /(?:dcf-harness-run-graph-mini__|hms__|hms--|(?<![\w-])hms(?![\w-])|dcfh-workspaces-list|dcfh-fade-rise)/;

/**
 * Documented native leftovers: `harness-memory-skills` keeps its native form
 * controls, table and buttons. B12 is standards-only and `evidence/ELEMENTS.md`
 * does not list this folder for native-element swaps.
 */
const STANDARDS_ONLY_NATIVE_FOLDERS = ["plugins/memory/src/ui/components/harness-memory-skills"];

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
  return B12_FOLDERS.flatMap((folder) => walk(folder));
}

function codeFiles(): string[] {
  return scopedFiles().filter((file) => /\.(ts|html|scss)$/.test(file) && !file.endsWith(".spec.ts"));
}

describe("batch B12 standards", () => {
  it("keeps a theme.ts in every B12 component folder", () => {
    for (const folder of B12_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B12 component", () => {
    const components = scopedFiles().filter(
      (file) => /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBe(4);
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

  it("has zero BEM, state, legacy-prefix hooks, inline styles or colour literals in B12 files", () => {
    for (const file of codeFiles()) {
      const source = read(file);
      expect({ file, bem: BEM_RE.test(source) }).toEqual({ file, bem: false });
      expect({ file, state: STATE_RE.test(source) }).toEqual({ file, state: false });
      expect({ file, prefix: PREFIX_RE.test(source) }).toEqual({ file, prefix: false });
      if (file.endsWith(".html")) {
        expect(source).not.toMatch(/(^|[^A-Za-z0-9_-])style\s*=/);
        expect(source).not.toContain("[style.");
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
    for (const folder of B12_FOLDERS) {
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
    for (const folder of B12_FOLDERS) {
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

  it("keeps at most one aria-live attribute per element and exposes data-slot hooks", () => {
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
      if (!STANDARDS_ONLY_NATIVE_FOLDERS.some((folder) => file.startsWith(`${folder}/`))) {
        expect({ file, hasSlot: source.includes("data-slot=") }).toEqual({ file, hasSlot: true });
      }
    }
  });

  it("keeps the reviewed non-BEM hooks, scss rule map and AA colour decisions on B12", () => {
    const graph = read("plugins/core/src/ui/components/run-graph-mini/theme.ts");
    expect(graph).toContain("root: 'dcf-harness-run-graph-mini");
    expect(graph).not.toContain("__");
    expect(graph).toContain("stroke-gray-500");
    expect(graph).toContain("stroke-gray-600");
    const memory = read("plugins/memory/src/ui/components/harness-memory-skills/theme.ts");
    expect(memory).toContain("root: 'dcf-harness-memory-skills");
    expect(memory).toContain("disabled:bg-gray-50 disabled:text-gray-500");
    expect(memory).not.toContain("hms");
    const list = read("plugins/workspaces/src/ui/components/harness-workspaces-list/theme.ts");
    expect(list).toContain("root: 'dcf-harness-workspaces-list");
    expect(list).toContain("dcf-harness-workspaces-grid");
    expect(list).toContain("animate-[dcf-harness-workspaces-enter_160ms_ease-out_both]");
    expect(list).not.toContain("dcfh-");
    const listScss = read(
      "plugins/workspaces/src/ui/components/harness-workspaces-list/harness-workspaces-list.component.scss"
    );
    expect(listScss).toContain(".dcf-harness-workspaces-grid .dcf-list-rows > ion-list");
    expect(listScss).toContain("@keyframes dcf-harness-workspaces-enter");
    expect(listScss).toContain("prefers-reduced-motion: reduce");
    expect(listScss).not.toContain("dcfh-");
  });

  it("keeps AA-safe dark contrast pairs and focus outlines on the B12 themes", () => {
    for (const file of scopedFiles().filter((candidate) => candidate.endsWith("theme.ts"))) {
      const source = read(file);
      const allowed = source
        .replace("plainNodeMarked: 'fill-primary-500 dark:fill-primary-400'", "")
        .replace("frame: 'fill-primary-500/10 stroke-primary-500 stroke-2 dark:stroke-primary-400'", "");
      expect({ file, primary400: /primary-400/.test(allowed) }).toEqual({ file, primary400: false });
      expect({ file, errorText400: /dark:[^\s'"]*text-error-400/.test(source) }).toEqual({
        file,
        errorText400: false,
      });
    }
    const graph = read("plugins/core/src/ui/components/run-graph-mini/theme.ts");
    expect(graph).toContain(
      "stateError: 'm-0 text-[length:calc(var(--dcf-font-size)*13.12/14)] text-error-600 dark:text-error-300'"
    );
    expect(graph).toContain("dark:focus-visible:outline-primary-300");
    expect(graph).toContain("plainNodeMarked: 'fill-primary-500 dark:fill-primary-400'");
    expect(graph).toContain("frame: 'fill-primary-500/10 stroke-primary-500 stroke-2 dark:stroke-primary-400'");
    const memory = read("plugins/memory/src/ui/components/harness-memory-skills/theme.ts");
    expect(memory).toContain("dark:focus-visible:outline-primary-300");
    expect(memory).toContain("dark:bg-primary-500/[0.12] dark:text-primary-200");
    expect(memory).toContain("dark:focus-within:outline-primary-300");
    expect(memory.match(/dark:text-error-300/g)?.length).toBe(4);
    const list = read("plugins/workspaces/src/ui/components/harness-workspaces-list/theme.ts");
    expect(list.match(/dark:text-error-300/g)?.length).toBe(2);
  });

  it("keeps tests and component specs free of the removed B12 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b12-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/parity").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
      ...uiFolders().flatMap((folder) => walk(folder)).filter((file) => file.endsWith(".spec.ts")),
    ];
    for (const file of files) {
      const source = read(file);
      expect({ file, stale: B12_STALE_SELECTOR_RE.exec(source)?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
