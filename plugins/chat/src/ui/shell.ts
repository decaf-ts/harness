/**
 * @module harness-chat/ui/shell
 * @description What the application needs from the chat plugin at start (`@decaf-ts/harness-chat/ui/shell`).
 * @summary No component of this plugin is imported from here.
 */
export { ChatPlugin } from "./plugin";
export * from "./tokens/agent-chat.tokens";
export * from "./tokens/agent-mentions.tokens";
export * from "./tokens/agent-skill.tokens";
export * from "./services/AgentChatService";
export * from "./services/model-catalog";
export * from "./services/model-favorites.service";
export * from "./provide";
export { HARNESS_CHAT_ENGINE } from "./services/chat-engine";
export type { HarnessChatEngine } from "./services/chat-engine";
export { WORKSPACE_APPROVAL_MODES } from "./services/workspace-composer";
export type { WorkspaceApprovalMode, WorkspaceComposer, WorkspaceComposerDraft } from "./services/workspace-composer";
