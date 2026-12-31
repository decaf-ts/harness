/**
 * @module harness/tests/unit/structure/icon-button-tooltips.test
 * @description Icon-only buttons of plugin templates name themselves with the kit tooltip
 * (`ngx-decaf-tooltip`), never with the native `title` attribute. The table lists the older
 * offenders outside `plugins/git`: it only goes down.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

/**
 * Icon-only buttons that still carry a native `title`, per template. Entries leave this list as
 * the templates move to `ngx-decaf-tooltip`; none may be added.
 */
const PENDING: Readonly<Record<string, number>> = {
  "plugins/chat/src/ui/components/at-file-picker/at-file-picker.component.html": 1,
  "plugins/chat/src/ui/components/attachment-preview/attachment-preview.component.html": 2,
  "plugins/chat/src/ui/components/chat/chat.component.html": 1,
  "plugins/chat/src/ui/components/command-claim-chip/command-claim-chip.component.html": 1,
  "plugins/chat/src/ui/components/goal-bar/goal-bar.component.html": 5,
  "plugins/chat/src/ui/components/message-actions/message-actions.component.html": 6,
  "plugins/chat/src/ui/components/model-selector/model-selector.component.html": 5,
  "plugins/chat/src/ui/components/reference-chip/reference-chip.component.html": 2,
  "plugins/chat/src/ui/components/reference-text/reference-text.component.html": 1,
  "plugins/core/src/ui/components/artifact-diff/artifact-diff.component.html": 1,
  "plugins/core/src/ui/components/code-block/code-block.component.html": 1,
  "plugins/files/src/ui/components/editor/editor.component.html": 1,
  "plugins/files/src/ui/components/tab/tab.component.html": 9,
  "plugins/side-panel/src/ui/components/tabs/tabs.component.html": 1,
  "plugins/voice/src/ui/components/capture-bar/capture-bar.component.html": 2,
  "plugins/voice/src/ui/components/panel/panel.component.html": 1,
  "plugins/workspaces/src/ui/components/info/info.component.html": 1,
  "plugins/workspaces/src/ui/components/list/list.component.html": 1,
  "plugins/workspaces/src/ui/components/panes/panes.component.html": 2,
};

function templates(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "dist", "lib"].includes(entry.name)) return [];
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return templates(path);
    return path.endsWith(".html") ? [path] : [];
  });
}

/** Text a button would expose to a reader, without its icon components. */
function labelText(inner: string): string {
  return inner
    .replace(/<ngx-decaf-icon\b[^>]*\/?>(?:<\/ngx-decaf-icon>)?/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z]+;/gi, "")
    .replace(/\{\{[^}]*\}\}/g, "x")
    .trim();
}

function offenders(): Record<string, number> {
  const found: Record<string, number> = {};
  for (const file of templates(join(ROOT, "plugins"))) {
    const template = readFileSync(file, "utf8");
    const pattern = /<(ngx-decaf-button|button)\b([^>]*)>([\s\S]*?)<\/\1>/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(template))) {
      const attrs = match[2];
      if (!/\btitle\]?\s*=/.test(attrs)) continue;
      if (/[\p{L}\p{N}]/u.test(labelText(match[3]))) continue;
      const key = relative(ROOT, file).split("\\").join("/");
      found[key] = (found[key] || 0) + 1;
    }
  }
  return found;
}

describe("icon-only buttons of plugin templates", () => {
  it("use the kit tooltip instead of a native title; only the listed older cases remain", () => {
    const actual = offenders();
    const keys = [...new Set([...Object.keys(actual), ...Object.keys(PENDING)])].sort();
    const differences = keys
      .filter((key) => actual[key] !== PENDING[key])
      .map((key) => `${key}: expected ${PENDING[key] ?? 0}, found ${actual[key] ?? 0}`);
    expect(differences).toEqual([]);
  });

  it("holds none in the git plugin", () => {
    const git = Object.keys(offenders()).filter((file) => file.startsWith("plugins/git/"));
    expect(git).toEqual([]);
  });
});
