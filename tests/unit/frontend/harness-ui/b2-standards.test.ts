import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";
import { baselineOfCommit } from "./chat-moved-folders";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B2_FOLDERS = [
  "plugins/projects/src/ui/components/harness-project-settings",
  "plugins/projects/src/ui/components/harness-projects-page",
  "plugins/core/src/ui/undrawn/harness-scoped-credentials",
  "plugins/core/src/ui/undrawn/harness-scoped-integrations",
  "plugins/projects/src/ui/components/harness-workspace-picker",
  "plugins/workspaces/src/ui/components/list",
  "plugins/workspaces/src/ui/undrawn/harness-workspaces-page",
  "plugins/workspaces/src/ui/components/harness-new-workspace-dialog",
];

/**
 * Folders of this batch created after the base commit: standards only, they have no base hook count of
 * their own; their hooks count under the folder they were extracted from (`EXTRACTED_FOLDERS`).
 */
const LATER_FOLDERS = ["plugins/workspaces/src/ui/components/harness-new-workspace-dialog"];

/**
 * Folders that received markup extracted from a B2 folder after the base commit. Their
 * `data-testid` hooks count for the folder they came from, so a move is not read as a loss.
 */
const EXTRACTED_FOLDERS: Record<string, string[]> = {
  "plugins/workspaces/src/ui/undrawn/harness-workspaces-page": [
    "plugins/workspaces/src/ui/components/harness-new-workspace-dialog",
  ],
  "plugins/workspaces/src/ui/components/list": [
    "plugins/workspaces/src/ui/components/row",
    "plugins/workspaces/src/ui/components/filter",
    "plugins/workspaces/src/ui/components/folder",
    "plugins/workspaces/src/ui/components/pinned",
    "plugins/workspaces/src/ui/components/conversations",
    "plugins/workspaces/src/ui/components/archive-dialog",
  ],
};

/** Every folder the batch owns: the listed ones and the folders carved out of them (the rules read them all). */
const ALL_FOLDERS = [...new Set([...B2_FOLDERS, ...Object.values(EXTRACTED_FOLDERS).flat()])];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;

/**
 * Documented native leftovers: the provider `<datalist>` hints (the library input has no
 * dedicated autocomplete hint API) and the projects activity `<table>` (rich tone cells and
 * header keys that do not fit `ngx-decaf-table`).
 */
const ALLOWED_NATIVE_LINES: Record<string, RegExp[]> = {
  "plugins/core/src/ui/undrawn/harness-scoped-integrations/harness-scoped-integrations.component.html": [
    /^\s*<option \[value\]="provider"><\/option>\s*$/,
  ],
  "plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html": [
    /^\s*<table \[class\]="theme\.table" data-testid="projects-table">\s*$/,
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
  return ALL_FOLDERS.flatMap((folder) => walk(folder));
}

function codeFiles(): string[] {
  return scopedFiles().filter((file) => /\.(ts|html|scss)$/.test(file) && !file.endsWith(".spec.ts") && !file.endsWith(".stories.ts"));
}

function nativeLines(file: string, source: string): string[] {
  const allowed = ALLOWED_NATIVE_LINES[file] ?? [];
  return source
    .split("\n")
    .filter((line) => NATIVE_RE.test(line))
    .filter((line) => !allowed.some((pattern) => pattern.test(line)));
}

describe("batch B2 standards and native elements", () => {
  it("keeps a theme.ts in every B2 component folder", () => {
    for (const folder of ALL_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector and templateUrl in every B2 component/page, with styleUrl when it has a stylesheet", () => {
    const components = scopedFiles().filter(
      (file) => /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBeGreaterThan(0);
    for (const file of components) {
      const source = read(file);
      expect(source).toContain("@Dynamic()");
      expect(source).toMatch(/selector:\s*['"]ngx-decaf-/);
      expect(source).toMatch(/templateUrl:\s*['"]/);
      if (existsSync(path.join(ROOT, file.replace(/\.ts$/, ".scss")))) {
        expect(source).toMatch(/styleUrl:\s*['"]/);
      } else {
        expect(source).not.toMatch(/\bstyleUrl\s*:/);
      }
      expect(source).not.toMatch(/\btemplate\s*:/);
      expect(source).not.toMatch(/\bstyles\s*:/);
    }
  });

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B2 files", () => {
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
    }
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B2_FOLDERS.filter((name) => !LATER_FOLDERS.includes(name))) {
      const baseFiles = git(["ls-tree", "-r", "--name-only", BASE_COMMIT, "--", baselineOfCommit(git, BASE_COMMIT, folder)])
        .split("\n")
        .filter((file) => file && /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"));
      const baseCount = baseFiles.reduce((total, file) => {
        return total + (git(["show", `${BASE_COMMIT}:${file}`]).match(/data-testid/g)?.length ?? 0);
      }, 0);
      const currentFiles = [folder, ...(EXTRACTED_FOLDERS[folder] ?? [])]
        .flatMap((current) => walk(current))
        .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"));
      const currentCount = currentFiles.reduce((total, file) => {
        return total + (read(file).match(/data-testid/g)?.length ?? 0);
      }, 0);
      expect({ folder, lost: Math.max(0, baseCount - currentCount) }).toEqual({ folder, lost: 0 });
    }
  });

  it("derives every control id from the component uid instead of fixed dcf ids", () => {
    for (const folder of ALL_FOLDERS) {
      for (const file of walk(folder).filter(
        (candidate) => /\.(component|page)\.ts$/.test(candidate) && !candidate.endsWith(".spec.ts")
      )) {
        const source = read(file);
        expect(source).not.toMatch(/\bid="dcf-/);
        expect(source).not.toMatch(/controlId="dcf-/);
      }
    }
  });

  it("names every B2 select and keeps at most one aria-live attribute per element", () => {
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
      if (file.match(/harness-(project-settings|projects-page|scoped-integrations|workspace-picker)/)) {
        for (const tag of source.match(/<ngx-decaf-select\b[^>]*>/g) ?? []) {
          expect({ file, tag, named: /\[label\]|\[placeholder\]/.test(tag) }).toEqual({
            file,
            tag,
            named: true,
          });
        }
      }
    }
  });
});
