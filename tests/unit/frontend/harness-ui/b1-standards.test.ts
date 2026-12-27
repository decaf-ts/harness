import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";
import { baselineOfCommit, movedOutOf } from "./chat-moved-folders";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B1_FOLDERS = [
  "src/ui/harness/chat/harness-decisions",
  "src/ui/harness/chat/harness-rewind-confirm",
  "src/ui/harness/chat/session-activities",
  "src/ui/harness/command-palette",
  "src/ui/harness/shell/harness-breadcrumb",
  "src/ui/harness/shell/harness-rail",
  "src/ui/harness/shell/harness-shell",
  "src/ui/harness/workspaces",
  "src/ui/harness/workspaces/harness-file-preview",
  "plugins/files/src/ui/components/tab",
];

const B1_SCOPED_FILES = [
  "plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.ts",
  "plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.html",
  "plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.scss",
  "plugins/workspaces/src/ui/undrawn/harness-workspace-session/theme.ts",
];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;

/**
 * Documented native leftovers: the file preview renders tabular (CSV) data
 * as a native `<table>`; the library has no read-only table component.
 */
const ALLOWED_NATIVE_LINES: Record<string, RegExp[]> = {
  "src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.html": [
    /<table\b/,
  ],
  "plugins/files/src/ui/components/tab/tab.component.html": [
    // Menu rows carry role="menuitem" (the library dropdown items are not used here).
    /^\s*<button$/,
    // Inline file path and rename/create name fields.
    /^\s*<input$/,
    // Hidden native pickers: a folder picker needs webkitdirectory on the input itself.
    /<input #(?:filePicker|folderPicker)\b/,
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
  const folders = [
    "src/ui/harness/chat/harness-decisions",
    "src/ui/harness/chat/harness-rewind-confirm",
    "src/ui/harness/chat/session-activities",
    "src/ui/harness/command-palette",
    "src/ui/harness/shell/harness-breadcrumb",
    "src/ui/harness/shell/harness-rail",
    "src/ui/harness/shell/harness-shell",
    "src/ui/harness/workspaces/harness-file-preview",
    "plugins/files/src/ui/components/tab",
  ];
  const files = folders.flatMap((folder) => walk(folder));
  files.push("plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.ts");
  files.push("plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.html");
  files.push("plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.scss");
  files.push("plugins/workspaces/src/ui/undrawn/harness-workspace-session/theme.ts");
  return files;
}

function codeFiles(): string[] {
  return scopedFiles().filter((file) => /\.(ts|html|scss)$/.test(file) && !file.endsWith(".spec.ts"));
}

/** Component/page folders of the batch (each one must own a theme.ts). */
const COMPONENT_FOLDERS = [
  "src/ui/harness/chat/harness-decisions",
  "src/ui/harness/chat/harness-rewind-confirm",
  "src/ui/harness/chat/session-activities",
  "src/ui/harness/command-palette",
  "src/ui/harness/shell/harness-breadcrumb",
  "src/ui/harness/shell/harness-rail",
  "src/ui/harness/shell/harness-shell",
  "plugins/workspaces/src/ui/undrawn/harness-workspace-session",
  "src/ui/harness/workspaces/harness-file-preview",
  "plugins/files/src/ui/components/tab",
];

describe("batch B1 standards and native elements", () => {
  it("keeps a theme.ts in every B1 component folder", () => {
    for (const folder of COMPONENT_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B1 component/page", () => {
    const components = scopedFiles().filter((file) => /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts"));
    expect(components.length).toBeGreaterThan(0);
    for (const file of components) {
      const source = read(file);
      expect(source).toContain("@Dynamic()");
      expect(source).toMatch(/selector:\s*['"]ngx-decaf-/);
      expect(source).toMatch(/templateUrl:\s*['"]/);
      expect(source).toMatch(/styleUrl:\s*['"]/);
      expect(source).not.toMatch(/\btemplate\s*:/);
      expect(source).not.toMatch(/\bstyles\s*:/);
    }
  });

  it("has zero BEM, state, legacy-prefix hooks, inline styles or target native elements in B1 files", () => {
    for (const file of codeFiles()) {
      const source = read(file);
      expect({ file, bem: BEM_RE.test(source) }).toEqual({ file, bem: false });
      expect({ file, state: STATE_RE.test(source) }).toEqual({ file, state: false });
      expect({ file, prefix: PREFIX_RE.test(source) }).toEqual({ file, prefix: false });
      if (file.endsWith(".html")) {
        expect(source).not.toMatch(/(^|[^A-Za-z0-9_-])style\s*=/);
        expect(source).not.toContain("[style.");
        const allowed = ALLOWED_NATIVE_LINES[file] ?? [];
        const native = source
          .split("\n")
          .filter((line) => NATIVE_RE.test(line))
          .filter((line) => !allowed.some((pattern) => pattern.test(line)));
        expect({ file, native }).toEqual({ file, native: [] });
      }
    }
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B1_FOLDERS) {
      const baseFiles = git(["ls-tree", "-r", "--name-only", BASE_COMMIT, "--", baselineOfCommit(git, BASE_COMMIT, folder)])
        .split("\n")
        .filter((file) => file && /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"));
      const baseCount = baseFiles.reduce((total, file) => {
        return total + (git(["show", `${BASE_COMMIT}:${file}`]).match(/data-testid/g)?.length ?? 0);
      }, 0);
      const currentFiles = [folder, ...movedOutOf(folder)].flatMap((current) => walk(current)).filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"));
      const currentCount = currentFiles.reduce((total, file) => {
        return total + (read(file).match(/data-testid/g)?.length ?? 0);
      }, 0);
      expect(currentCount).toBeGreaterThanOrEqual(baseCount);
    }
  });

  it("keeps the B1 page split as a sibling template, styleUrl and theme", () => {
    for (const file of B1_SCOPED_FILES) {
      expect(existsSync(path.join(ROOT, file))).toBe(true);
    }
    const page = read("plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.ts");
    expect(page).toContain("@Dynamic()");
    expect(page).toMatch(/selector: ['"]ngx-decaf-harness-workspace-session['"]/);
    expect(page).toMatch(/templateUrl: ['"]\.\/harness-workspace-session\.page\.html['"]/);
    expect(page).toMatch(/styleUrl: ['"]\.\/harness-workspace-session\.page\.scss['"]/);
    expect(page).not.toMatch(/host:\s*\{/);
  });
});
