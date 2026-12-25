/**
 * @module harness/tests/unit/frontend/harness-ui/chat-moved-folders
 * @summary The folders that moved into the chat and workspaces plugins: where each one is and where it was.
 * The standards tests read the old folder as the baseline of the new one.
 */
const CHAT = "plugins/chat/src/ui/components";

const fromAgent = (prefix: string, names: string): [string, string][] =>
  names.split(" ").map((name) => [`${CHAT}/${name}`, `src/ui/agent/components/${prefix}${name}`]);

/**
 * New folder to old folder, for the 26 chat components and the workspace chat screen. The 27th, the Markdown reader, went on
 * to the core plugin: `file-preview-markdown.test.ts`.
 */
export const MOVED_FROM: Readonly<Record<string, string>> = Object.fromEntries([
  ...fromAgent(
    "chat-",
    "attachment-input attachment-preview code-block composer context-meter conversation greeting icon " +
      "message message-actions mic-button model-selector navigation reasoning reference-text slash-commands " +
      "telemetry thinking-message tool"
  ),
  ...fromAgent("harness-", "command-claim-chip command-popup-select feedback-dialog skill-source-preview"),
  [`${CHAT}/skill-row`, "src/ui/harness/chat/skill-row"],
  [`${CHAT}/at-file-picker`, "src/ui/harness/chat/harness-at-file-picker"],
  [`${CHAT}/reference-chip`, "src/ui/harness/workspaces/harness-composer-reference-chip"],
  ["plugins/workspaces/src/ui/components/chat", "src/ui/harness/workspaces/harness-workspace-chat"],
]);

/** The folder to read in an older commit for the folder of today. */
export const baselineOf = (folder: string): string => MOVED_FROM[folder] ?? folder;
