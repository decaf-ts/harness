/**
 * Public API for the `@harness/agent` secondary entry point.
 *
 * Agent conversation UI over a graph workflow run, composed from the
 * `/diagrams` public surface.
 */
export * from './index';
export * from './utils/markdown';
export * from './components/chat-markdown/chat-markdown.component';
export * from './components/chat-markdown/theme';
export { resolveProviderMark } from './utils/providerMark';
export type { ProviderMark } from './utils/providerMark';
