/** @module agent/components/chat-artifact/theme */
import type { AgentChatArtifactKind, AgentChatArtifactVisibility } from '@decaf-ts/harness-chat/shared';

export interface IChatArtifactTheme {
  readonly root: string;
  readonly header: string;
  readonly kind: string;
  readonly kindState: Readonly<Record<AgentChatArtifactKind, string>>;
  readonly icon: string;
  readonly title: string;
  readonly actions: string;
  readonly visibility: string;
  readonly close: string;
  readonly body: string;
  readonly content: string;
  readonly streamingContent: string;
  readonly image: string;
  readonly empty: string;
  readonly footer: string;
  readonly kindIcons: Readonly<Record<AgentChatArtifactKind, string>>;
  readonly visibilityIcons: Readonly<Record<AgentChatArtifactVisibility, string>>;
}

export const chatArtifactTheme = {
  root: 'dcf-agent-artifact flex h-full min-h-64 min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  header:
    'flex min-w-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-2',
  kind: 'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*10.56/14)] font-semibold uppercase tracking-wide',
  kindState: {
    text: 'border-[var(--dcf-harness-color-border)] text-[var(--dcf-harness-fg-muted)] forced-colors:border-[CanvasText] forced-colors:text-[CanvasText]',
    code: 'border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)] forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    image:
      'border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)] forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    sheet:
      'border-[var(--dcf-harness-color-success)] text-[var(--dcf-harness-color-text-success)] forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
  },
  icon: 'h-4 w-4 shrink-0',
  title: 'my-0 min-w-0 flex-1 truncate text-sm font-semibold',
  actions: 'inline-flex shrink-0 items-center gap-1',
  visibility:
    'inline-flex items-center gap-1 text-xs capitalize text-[var(--dcf-harness-fg-muted)]',
  close:
    'dcf-touch-target inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-transparent bg-transparent text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  body: 'flex min-h-0 min-w-0 flex-1 overflow-auto',
  content:
    'm-0 min-h-6 min-w-6 flex-1 whitespace-pre-wrap break-words p-3 font-mono text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  streamingContent: 'opacity-60',
  image: 'm-auto block max-h-full max-w-full object-contain',
  empty: 'mx-auto my-4 min-h-32 max-w-xl',
  footer:
    'flex items-center gap-1 border-t border-[var(--dcf-harness-color-border)] px-3 py-1.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  kindIcons: { text: 'file', code: 'pencil', image: 'image', sheet: 'box' },
  visibilityIcons: { private: 'user', shared: 'file', public: 'bot' },
} as const satisfies IChatArtifactTheme;
