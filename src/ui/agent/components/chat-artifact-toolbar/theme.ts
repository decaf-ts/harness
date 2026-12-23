/** @module agent/components/chat-artifact-toolbar/theme */
import type { AgentChatArtifactKind, AgentChatArtifactTool } from '@decaf-ts/harness-chat/shared';

export const DEFAULT_AGENT_CHAT_ARTIFACT_TOOLS: AgentChatArtifactTool[] = [
  { kind: 'text', icon: 'file' },
  { kind: 'code', icon: 'pencil' },
  { kind: 'image', icon: 'image' },
  { kind: 'sheet', icon: 'box' },
];

export interface IChatArtifactToolbarTheme {
  readonly root: string;
  readonly tool: string;
  readonly toolState: Readonly<Record<'active' | 'inactive', string>>;
  readonly icon: string;
  readonly label: string;
  readonly kindIcons: Readonly<Record<AgentChatArtifactKind, string>>;
}

export const chatArtifactToolbarTheme = {
  root: 'dcf-agent-artifact-toolbar flex min-w-0 flex-wrap items-center gap-1 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-1 forced-colors:border-[CanvasText] forced-colors:bg-[Canvas]',
  tool: 'dcf-touch-target inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none forced-colors:focus-visible:outline-[Highlight]',
  toolState: {
    active:
      'border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)] forced-colors:border-[Highlight] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]',
    inactive:
      'border border-transparent bg-transparent text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  },
  icon: 'h-4 w-4 shrink-0',
  label: '',
  kindIcons: { text: 'file', code: 'pencil', image: 'photo', sheet: 'box' },
} as const satisfies IChatArtifactToolbarTheme;
