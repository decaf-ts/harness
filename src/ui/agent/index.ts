/**
 * @module for-angular/agent
 * @summary Public barrel for the `for-angular/agent` chat UI export.
 * @description Re-exports the complete agent chat surface: transport contract
 * types, injection tokens, decaf ui-decorator models, the envelope fold,
 * the envelope → `UIMessageChunk` producer and legacy-transport adapter,
 * transcript renderer, the shared media-URL allowlist ({@link safeMediaUrl}),
 * transport/service implementations (including the
 * deterministic fake transport and in-memory data sources), the translation
 * fallback pipe, the standalone `ngx-decaf-agent-chat` composition root, and
 * every per-family chat component (`ngx-decaf-chat-*`).
 */
export * from './models/AgentChatComposerModel';
export * from './models/AgentChatMessageModel';
export * from './services/AgentChatFakeTransport';
export * from './components/agent-chat/agent-chat.component';
export * from './components/agent-chat/theme';
export * from './components/chat-header/chat-header.component';
export * from './components/chat-header/theme';
export * from './components/chat-message-editor/chat-message-editor.component';
export * from './components/chat-message-editor/theme';
export * from './components/chat-history/chat-history.component';
export * from './components/chat-history/theme';
export * from './components/chat-history-item/chat-history-item.component';
export * from './components/chat-history-item/theme';
export * from './components/chat-knowledge-base-selector/chat-knowledge-base-selector.component';
export * from './components/chat-knowledge-base-selector/theme';
export * from './components/chat-attachment-part/chat-attachment-part.component';
export * from './components/chat-attachment-part/theme';
export * from './components/chat-suggested-actions/chat-suggested-actions.component';
export * from './components/chat-suggested-actions/theme';
export * from './components/chat-visibility-selector/chat-visibility-selector.component';
export * from './components/chat-visibility-selector/theme';
export * from './components/chat-suggestion-dialog/chat-suggestion-dialog.component';
export * from './components/chat-suggestion-dialog/theme';
export * from './components/chat-structured-object/chat-structured-object.component';
export * from './components/chat-structured-object/theme';
export * from './components/chat-notification/chat-notification.component';
export * from './components/chat-notification/theme';
export * from './components/chat-artifact/chat-artifact.component';
export * from './components/chat-artifact/theme';
export * from './components/chat-artifact-document/chat-artifact-document.component';
export * from './components/chat-artifact-document/theme';
export * from './components/chat-artifact-skeleton/chat-artifact-skeleton.component';
export * from './components/chat-artifact-skeleton/theme';
export * from './components/chat-artifact-toolbar/chat-artifact-toolbar.component';
export * from './components/chat-artifact-toolbar/theme';
export * from './components/chat-artifact-version-footer/chat-artifact-version-footer.component';
export * from './components/chat-artifact-version-footer/theme';
export * from './components/chat-artifact-console/chat-artifact-console.component';
export * from './components/chat-artifact-console/theme';
export * from './components/chat-artifact-editor/chat-artifact-editor.component';
export * from './components/chat-artifact-editor/theme';
export * from './components/chat-tool-orders/chat-tool-orders.component';
export * from './components/chat-tool-orders/theme';
export * from './components/chat-tool-tracker/chat-tool-tracker.component';
export * from './components/chat-tool-tracker/theme';
export * from './components/chat-tool-weather/chat-tool-weather.component';
export * from './components/chat-tool-weather/theme';
export * from './components/chat-workflow-status/chat-workflow-status.component';
export * from './components/chat-workflow-status/theme';
export * from './components/chat-agent-step/chat-agent-step.component';
export * from './components/chat-agent-step/theme';
export * from './components/chat-nested-agent/chat-nested-agent.component';
export * from './components/chat-nested-agent/theme';
export * from './components/chat-progress/chat-progress.component';
export * from './components/chat-progress/theme';
export * from './components/chat-approval/chat-approval.component';
export * from './components/chat-approval/theme';
export * from './components/agent-sidebar/agent-sidebar.component';
export * from './components/agent-sidebar/theme';
export * from './components/agent-settings-drawer/agent-settings-drawer.component';
export * from './components/agent-settings-drawer/theme';
export * from './components/agent-session-header/agent-session-header.component';
export * from './components/agent-session-header/theme';
export * from './components/agent-composer-shell/agent-composer-shell.component';
export * from './components/agent-composer-shell/theme';
export * from './components/agent-composer-shell/agent-composer-slot.directive';
