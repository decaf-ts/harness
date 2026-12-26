/**
 * @module harness/tests/unit/frontend/harness-ui/chat-moved-folders
 * @summary The folders that moved into the chat and workspaces plugins: where each one is and where it was.
 * The standards tests read the old folder as the baseline of the new one.
 */
const CHAT = "plugins/chat/src/ui/components";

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
  [`${CHAT}/skill-row`, "src/ui/harness/chat/skill-row"],
  [`${CHAT}/at-file-picker`, "src/ui/harness/chat/harness-at-file-picker"],
  [`${CHAT}/reference-chip`, "src/ui/harness/workspaces/harness-composer-reference-chip"],
  ["plugins/workspaces/src/ui/components/chat", "src/ui/harness/workspaces/harness-workspace-chat"],
]);

/** Folders that left the chat plugin for the core one, and where each was before the move. */
const MOVED_ON: Readonly<Record<string, string>> = {
  "plugins/core/src/ui/components/code-block": "src/ui/agent/components/chat-code-block",
};

/** The folder to read in an older commit for the folder of today. */
export const baselineOf = (folder: string): string => MOVED_FROM[folder] ?? MOVED_ON[folder] ?? folder;
