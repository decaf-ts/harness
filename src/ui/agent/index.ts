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
