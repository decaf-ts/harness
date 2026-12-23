/** @module agent/components/chat-artifact-document/theme */
import type { AgentChatArtifactDocumentStatus, AgentChatArtifactKind } from '@decaf-ts/harness-chat/shared';

export interface IChatArtifactDocumentTheme {
  readonly root: string;
  readonly header: string;
  readonly tool: string;
  readonly toolName: string;
  readonly status: string;
  readonly statusState: Readonly<Record<AgentChatArtifactDocumentStatus, string>>;
  readonly error: string;
  readonly errorIcon: string;
  readonly errorMessage: string;
  readonly retry: string;
  readonly preview: string;
  readonly previewHeader: string;
  readonly kind: string;
  readonly kindState: Readonly<Record<AgentChatArtifactKind, string>>;
  readonly title: string;
  readonly version: string;
  readonly image: string;
  readonly content: string;
  readonly empty: string;
  readonly placeholder: string;
}

export const chatArtifactDocumentTheme = {
  root: 'dcf-agent-artifact-document flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  header:
    'flex min-w-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-xs forced-colors:border-[CanvasText]',
  tool: 'inline-flex min-w-0 items-center gap-1 text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]',
  toolName:
    'truncate rounded bg-[var(--dcf-harness-bg-2)] px-1.5 py-0.5 font-mono text-[var(--dcf-harness-fg)] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  status:
    'ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*10.88/14)] font-semibold capitalize',
  statusState: {
    pending:
      'border-[var(--dcf-harness-color-border)] text-[var(--dcf-harness-fg-muted)] forced-colors:border-[CanvasText] forced-colors:text-[CanvasText]',
    loading:
      'border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)] forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    succeeded:
      'border-[var(--dcf-harness-color-success)] text-[var(--dcf-harness-color-text-success)] forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    failed:
      'border-[var(--dcf-harness-color-danger)] text-[var(--dcf-harness-color-text-danger)] forced-colors:border-[Mark] forced-colors:text-[Mark]',
  },
  error:
    'flex min-w-0 items-start gap-2 bg-[var(--dcf-harness-bg-2)] p-3 text-[var(--dcf-harness-color-text-danger)] forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
  errorIcon: 'mt-1 shrink-0',
  errorMessage: 'm-0 min-w-0 flex-1 text-sm',
  retry:
    'dcf-touch-target min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  preview: 'min-w-0',
  previewHeader:
    'flex min-w-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-2 forced-colors:border-[CanvasText]',
  kind: 'rounded-full border px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*10.88/14)] font-semibold uppercase tracking-wide',
  kindState: {
    text: 'border-[var(--dcf-harness-color-border)] text-[var(--dcf-harness-fg-muted)] forced-colors:border-[CanvasText] forced-colors:text-[CanvasText]',
    code: 'border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)] forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    image:
      'border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)] forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    sheet:
      'border-[var(--dcf-harness-color-success)] text-[var(--dcf-harness-color-text-success)] forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
  },
  title: 'my-0 min-w-0 flex-1 truncate text-sm font-semibold',
  version: 'shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]',
  image: 'mx-auto block max-h-[28rem] max-w-full object-contain p-3',
  content:
    'm-0 max-h-[28rem] min-w-0 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-sm leading-relaxed',
  empty:
    'm-0 px-3 py-5 text-sm text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]',
  placeholder:
    'flex min-h-20 items-center gap-2 px-3 py-4 text-sm text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]',
} as const satisfies IChatArtifactDocumentTheme;
