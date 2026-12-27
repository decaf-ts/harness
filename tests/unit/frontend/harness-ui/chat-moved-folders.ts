/**
 * @module harness/tests/unit/frontend/harness-ui/chat-moved-folders
 * @summary The folders that moved into the chat and workspaces plugins: where each one is and where it was.
 * The standards tests read the old folder as the baseline of the new one.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect } from "vitest";

const CHAT = "plugins/chat/src/ui/components";

/** What `move-ui.mjs` recorded: the new folder of each move, by the old folder it came from. */
const MOVED: Readonly<Record<string, string>> = JSON.parse(readFileSync(resolve(__dirname, "moved-folders.json"), "utf8"));

const fromAgent = (prefix: string, names: string): [string, string][] =>
  names.split(" ").map((name) => [`${CHAT}/${name}`, `src/ui/agent/components/${prefix}${name}`]);

/**
 * New folder to old folder, for the 25 chat components and the workspace chat screen. Two more, the Markdown reader
 * (`file-preview-markdown.test.ts`) and the code block, went on to the core plugin.
 */
export const MOVED_FROM: Readonly<Record<string, string>> = Object.fromEntries([
  ...fromAgent(
    "chat-",
    "attachment-input attachment-preview composer context-meter conversation greeting icon " +
      "message message-actions mic-button model-selector navigation reasoning reference-text slash-commands " +
      "telemetry thinking-message tool"
  ),
  ...fromAgent("harness-", "command-claim-chip command-popup-select feedback-dialog skill-source-preview"),
  [`${CHAT}/skill-row`, "plugins/core/src/ui/undrawn/skill-row"],
  [`${CHAT}/at-file-picker`, "plugins/core/src/ui/undrawn/harness-at-file-picker"],
  [`${CHAT}/reference-chip`, "src/ui/harness/workspaces/harness-composer-reference-chip"],
  ["plugins/workspaces/src/ui/components/chat", "src/ui/harness/workspaces/harness-workspace-chat"],
]);

/** Folders that left the chat plugin for the core one, and where each was before the move. */
const MOVED_ON: Readonly<Record<string, string>> = {
  "plugins/core/src/ui/components/code-block": "src/ui/agent/components/chat-code-block",
};

/** The folder to read in an older commit for the folder of today. */
export const baselineOf = (folder: string): string => MOVED[folder] ?? MOVED_FROM[folder] ?? MOVED_ON[folder] ?? folder;

/** The folders that left `folder` for a plugin, to count their hooks with the folder they came from. */
export const movedOutOf = (folder: string): string[] =>
  Object.entries(MOVED)
    .filter(([, old]) => old === folder || old.startsWith(`${folder}/`))
    .map(([next]) => next);

/**
 * The folder to read in an old commit for the folder of today, checked to hold files there.
 * @summary A baseline folder that does not exist in the old commit counts zero hooks and the test passes
 * with nothing proven, so the old folder is asserted to have files in that commit.
 * @param {(args: string[]) => string} git - runs git in the repository root and returns its output.
 * @param {string} commit - the old commit the standards tests read.
 * @param {string} folder - the folder of today.
 * @return {string} the old folder, which has files at `commit`.
 */
export function baselineOfCommit(git: (args: string[]) => string, commit: string, folder: string): string {
  const baseline = baselineOf(folder);
  const recorded = MOVED[folder];
  if (recorded) {
    const files = git(["ls-tree", "-r", "--name-only", commit, "--", recorded]).split("\n").filter(Boolean);
    expect(files.length, `${folder}: ${recorded} has no files at ${commit}`).toBeGreaterThan(0);
  }
  return baseline;
}
