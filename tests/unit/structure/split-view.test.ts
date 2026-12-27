/**
 * @module harness/tests/unit/structure/split-view.test
 * @summary One class has the rules of a conversation: the page service keeps lists and route,
 * the conversation service holds the state of one conversation, and only the workspaces plugin
 * and the two transports of the application name it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const filesUnder = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length + 1))
    .filter((file) => file.endsWith(".ts") && !/\.(spec|stories)\.ts$/.test(file));

describe("the split of one conversation", () => {
  it("C10 one class has the rules of a conversation", () => {
    const page = read("plugins/workspaces/src/ui/services/workspace.service.ts");
    const conversation = read("plugins/workspaces/src/ui/services/conversation.service.ts");

    for (const state of [
      /readonly\s+(?:turnEvents|queued|pendingApprovals|pendingQuestions|approvalSecret|approvalPinLength|sandboxEnforced|fastMode|autoCompact|contextReading|branch)\s*=\s*signal/,
      /private\s+(?:composer|waiting|firstMessage|goalState|turnEvents|permissionWrite|freshConversation|transcriptSeq|approvalTimer|restoredQueue)\b/,
      /\b(?:composerDrafts|goalState|permissionWrite|firstMessage|restoredQueue)\b/,
      /\b(?:persistQueue|restoreQueue|flushQueued|refreshPendingApprovals|loadTranscript)\b/,
    ]) {
      expect([state.source, state.test(page)]).toEqual([state.source, false]);
    }
    for (const state of [
      /readonly\s+(?:queued|pendingApprovals|pendingQuestions|approvalSecret|approvalMode|selectedModel|approvalPinLength|contextReading|branch)\s*=\s*signal/,
      /private\s+readonly\s+turnEvents\s*=\s*signal/,
      /private\s+readonly\s+conversation\s*=\s*signal/,
      /private\s+composer:\s*WorkspaceComposer\s*\|\s*null/,
      /readonly\s+goal\s*=\s*computed/,
    ]) {
      expect([state.source, state.test(conversation)]).toEqual([state.source, true]);
    }

    const allowed = [
      "src/frontend/src/app/transport/harness-agent-chat.transport.ts",
      "src/frontend/src/app/transport/harness-agent-command.transport.ts",
    ];
    const sources = [...filesUnder("plugins"), ...filesUnder("src/frontend/src")];
    const named = sources.filter(
      (file) => /\bDcfHarnessConversationService\b/.test(read(file)) && !file.startsWith("plugins/workspaces/src/") && !allowed.includes(file)
    );
    expect(named).toEqual([]);

    const provide = read("plugins/chat/src/ui/provide.ts");
    const rootProviders = provide.slice(provide.indexOf("return makeEnvironmentProviders"));
    expect(rootProviders).not.toMatch(/AgentChatService|HARNESS_CHAT_ENGINE|AGENT_CHAT_TRANSPORT/);
  });

  it("the texts of the split view exist in both languages", () => {
    const en = JSON.parse(read("plugins/workspaces/src/ui/i18n/en.json"));
    const pt = JSON.parse(read("plugins/workspaces/src/ui/i18n/pt.json"));
    const keys = [
      "harness.workspace.split.close",
      "harness.workspace.split.closeHint",
      "harness.workspace.split.closeHintMac",
      "harness.workspace.split.showOther",
      "harness.workspace.split.resize",
      "harness.workspace.split.unsentKept",
      "harness.sessionsList.session.splitView",
    ];
    const readKey = (doc: Record<string, unknown>, key: string): unknown =>
      key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown>)?.[part], doc);
    for (const key of keys) {
      expect(readKey(en, key)).toBeTruthy();
      expect(readKey(pt, key)).toBeTruthy();
    }
  });
});
