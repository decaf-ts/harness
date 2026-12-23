/** @module agent/components/chat-artifact-console/theme */
import type { AgentChatConsoleLevel } from '@decaf-ts/harness-chat/shared';

export interface IChatArtifactConsoleTheme {
  readonly root: string;
  readonly handle: string;
  readonly grip: string;
  readonly header: string;
  readonly title: string;
  readonly count: string;
  readonly clear: string;
  readonly body: string;
  readonly row: string;
  readonly level: string;
  readonly time: string;
  readonly text: string;
  readonly empty: string;
  readonly levelState: Readonly<Record<AgentChatConsoleLevel, string>>;
}

export const chatArtifactConsoleTheme = {
  root: 'dcf-agent-artifact-console flex min-h-12 min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-alias-code-bg)] text-[var(--dcf-harness-fg-muted)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  handle:
    'flex min-h-6 shrink-0 cursor-ns-resize touch-none items-center justify-center border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-alias-code-bg)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:focus-visible:outline-[Highlight]',
  grip: 'h-1 w-8 rounded-full bg-[var(--dcf-harness-fg-muted)] forced-colors:bg-[CanvasText]',
  header:
    'flex min-h-9 min-w-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-alias-code-bg)] px-2 text-xs text-[var(--dcf-harness-fg-muted)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  title: 'font-semibold',
  count: 'font-mono text-[length:calc(var(--dcf-font-size)*10.88/14)] text-[var(--dcf-harness-fg-muted)]',
  clear:
    'dcf-touch-target ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 text-xs text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:border-[CanvasText] forced-colors:text-[CanvasText] forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  body: 'min-h-0 flex-1 overflow-auto py-1',
  row: 'flex min-w-0 items-baseline gap-2 px-2 py-0.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words',
  level:
    'w-10 shrink-0 text-[length:calc(var(--dcf-font-size)*9.6/14)] font-semibold uppercase tracking-wide',
  time: 'shrink-0 text-[length:calc(var(--dcf-font-size)*10.24/14)] text-[var(--dcf-harness-fg-muted)]',
  text: 'min-w-0 flex-1',
  empty: 'm-0 px-2 py-3 text-xs text-[var(--dcf-harness-fg-muted)]',
  levelState: {
    log: 'text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]',
    info: 'text-[var(--dcf-harness-fg)] forced-colors:text-[Highlight]',
    warn: 'bg-[var(--dcf-harness-bg-1)] text-[var(--dcf-harness-color-warning)] forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
    error:
      'bg-[var(--dcf-harness-bg-1)] text-[var(--dcf-harness-color-text-danger)] forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
    debug: 'italic text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]',
  },
} as const satisfies IChatArtifactConsoleTheme;
