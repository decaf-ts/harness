/**
 * @module harness/tests/unit/structure/chat-split.test
 * @summary The chat stands alone: what the plugin does not know, who the Workspace page mounts and the size
 * of the two components.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const filesUnder = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length + 1));

describe("the split of the chat", () => {
  it("C25 the chat plugin does not know the workspace nor the router", () => {
    // One spec is left out: it builds its fixtures with `sessionTranscript`, a helper of the workspaces plugin.
    const fixtures = "plugins/chat/src/ui/components/chat/chat.component.spec.ts";
    const files = filesUnder("plugins/chat/src").filter((file) => file !== fixtures);
    expect(files.length).toBeGreaterThan(100);
    // The two contracts of the chat that move into the plugin in part 3a of `src-ui-move` are held to the same rule now.
    const moving = [
      "plugins/chat/src/ui/services/workspace-composer.ts",
      "plugins/chat/src/ui/services/chat-engine.ts",
    ];
    const named = /\bWorkspaceService\b|\bHARNESS_WORKSPACE_API\b|\bRouter\b|harness-workspaces|plugins\/workspaces/;
    expect([...files, ...moving].filter((file) => named.test(read(file)))).toEqual([]);
  });

  it("C34 the page mounts the workspace binding", () => {
    const page = read("src/frontend/src/app/pages/workspace/WorkspacePageModel.ts");
    expect(page).toMatch(/@uislot\(DcfHarnessWorkspacesPanesComponent\)\s+override main!: string;/);
    const panes = read("plugins/workspaces/src/ui/components/panes/panes.component.ts");
    expect(panes).toMatch(/DcfHarnessWorkspacesChatComponent/);
    const sources = ["src/frontend/src", "src/ui", "plugins/chat/src", "plugins/workspaces/src"].flatMap(filesUnder);
    // written in two parts: C11 forbids this file to name the old class
    const old = new RegExp(`\\bHarnessWorkspace${"ChatComponent"}\\b`);
    expect(sources.filter((file) => old.test(read(file)))).toEqual([]);
  });

  it("C35 the chat is split", () => {
    for (const file of ["plugins/chat/src/ui/components/chat/chat.component.ts", "plugins/workspaces/src/ui/components/chat/chat.component.ts"]) {
      expect({ file, lines: read(file).split("\n").length <= 900 }).toEqual({ file, lines: true });
    }
    for (const name of ["slash", "at-file"]) {
      expect(existsSync(join(ROOT, `plugins/chat/src/ui/services/${name}.controller.ts`))).toBe(true);
      expect(existsSync(join(ROOT, `plugins/chat/src/ui/services/${name}.controller.spec.ts`))).toBe(true);
    }
  });
});
