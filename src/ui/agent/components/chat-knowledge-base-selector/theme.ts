/**
 * @module agent/components/chat-knowledge-base-selector/theme
 * @description Visual slots for the chat knowledge base selection dialog.
 * @summary Keeps the modal shell, dialog chrome, entry rows, upload queue and footer on the
 * local Tailwind palette. Every slot maps 1:1 to a `theme.*` binding in
 * `chat-knowledge-base-selector.component.html`.
 */

/**
 * @description Visual slots of the knowledge base selection dialog.
 * @summary Groups the overlay (`root`, `backdrop`, `panel`), the header actions, the loading
 * skeletons, the empty state, the toolbar, the entry rows, the upload queue and the footer.
 * The `iconButton` and `danger` slots are shared by the header and per-row icon controls.
 *
 * @interface IChatKnowledgeBaseSelectorTheme
 * @memberOf module:agent/components/chat-knowledge-base-selector/theme
 */
export interface IChatKnowledgeBaseSelectorTheme {
  readonly root: string;
  readonly backdrop: string;
  readonly panel: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly badge: string;
  readonly headerActions: string;
  readonly iconButton: string;
  readonly fileInput: string;
  readonly body: string;
  readonly status: string;
  readonly skeletonRow: string;
  readonly skeletonCheck: string;
  readonly skeletonLines: string;
  readonly skeletonLine: string;
  readonly skeletonLineShort: string;
  readonly empty: string;
  readonly emptyState: string;
  readonly emptyText: string;
  readonly uploadAction: string;
  readonly toolbar: string;
  readonly selectAll: string;
  readonly clear: string;
  readonly list: string;
  readonly row: string;
  readonly entry: string;
  readonly entryCheckbox: string;
  readonly entryName: string;
  readonly entryMeta: string;
  readonly entryActions: string;
  readonly danger: string;
  readonly queue: string;
  readonly queueTitle: string;
  readonly queueList: string;
  readonly queueRow: string;
  readonly queueName: string;
  readonly queueStatus: string;
  readonly queueDismiss: string;
  readonly footer: string;
  readonly footerCount: string;
  readonly done: string;
}

/**
 * @description Tailwind class strings of the knowledge base selection dialog.
 * @summary Single palette source for the template, its skeleton rows, empty and toolbar states,
 * the entry rows and the serial upload queue. Class strings are asserted slot by slot through
 * the rendered DOM in `chat-knowledge-base-selector.component.spec.ts`.
 *
 * @const chatKnowledgeBaseSelectorTheme
 * @type {IChatKnowledgeBaseSelectorTheme}
 * @memberOf module:agent/components/chat-knowledge-base-selector/theme
 */
export const chatKnowledgeBaseSelectorTheme = {
  root: 'dcf-chat-knowledge-base-selector fixed inset-0 z-50 flex items-center justify-center p-4',
  backdrop: 'absolute inset-0 bg-[var(--dcf-harness-alias-surface-scrim)]',
  panel:
    'relative z-20 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] text-[var(--dcf-harness-fg)] shadow-2xl',
  header:
    'flex items-start justify-between gap-4 border-b border-[var(--dcf-harness-color-border)] p-4',
  heading: 'flex min-w-0 items-center gap-3',
  title: 'm-0 text-base font-semibold',
  badge:
    'inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-[var(--dcf-harness-interactive-active)] px-2 text-xs font-semibold text-[var(--dcf-harness-fg)]',
  headerActions: 'flex items-center gap-2',
  iconButton:
    'inline-flex min-h-6 min-w-6 items-center justify-center rounded-md bg-transparent p-1 text-[var(--dcf-harness-fg)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-40',
  fileInput: 'sr-only absolute h-px w-px opacity-0',
  body: 'min-h-0 flex-1 space-y-3 overflow-y-auto p-4',
  status: 'm-0 text-center text-sm text-[var(--dcf-harness-fg-muted)]',
  skeletonRow:
    'flex animate-pulse items-center gap-3 rounded-lg border border-[var(--dcf-harness-color-border)] p-3',
  skeletonCheck: 'h-5 w-5 rounded bg-[var(--dcf-harness-bg-2)]',
  skeletonLines: 'flex flex-1 flex-col gap-2',
  skeletonLine: 'h-3 w-3/4 rounded bg-[var(--dcf-harness-bg-2)]',
  skeletonLineShort: 'h-2 w-1/3 rounded bg-[var(--dcf-harness-bg-2)]',
  empty: 'flex flex-col items-center gap-3 py-8 text-center',
  emptyState: 'border-0 bg-transparent p-0 shadow-none',
  emptyText: 'm-0 text-sm text-[var(--dcf-harness-fg-muted)]',
  uploadAction:
    'inline-flex min-h-6 items-center gap-2 rounded-md bg-[var(--dcf-harness-color-primary)] px-3 py-1 text-sm font-medium text-[var(--dcf-harness-color-primary-contrast)] outline-none hover:bg-[var(--dcf-harness-color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  toolbar:
    'flex items-center justify-between gap-3 border-b border-[var(--dcf-harness-color-border)] pb-3',
  selectAll: 'flex items-center',
  clear:
    'inline-flex min-h-6 items-center rounded-md bg-transparent px-2 py-1 text-sm text-[var(--dcf-harness-fg)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  list: 'm-0 flex list-none flex-col gap-2 p-0',
  row: 'flex items-center justify-between gap-3 rounded-lg border border-[var(--dcf-harness-color-border)] p-3',
  entry: 'flex min-w-0 flex-1 flex-col gap-1',
  entryCheckbox:
    'min-h-6 min-w-6 shrink-0 cursor-pointer items-center',
  entryName: 'min-w-0',
  entryMeta: 'pl-8 text-xs text-[var(--dcf-harness-fg-muted)]',
  entryActions: 'flex shrink-0 items-center gap-1',
  danger:
    'inline-flex min-h-6 min-w-6 items-center justify-center rounded-md bg-transparent p-1 text-[var(--dcf-harness-color-text-danger)] outline-none hover:bg-[var(--dcf-harness-bg-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-danger)] disabled:cursor-not-allowed disabled:opacity-40',
  queue: 'rounded-lg border border-[var(--dcf-harness-color-border)] p-3',
  queueTitle: 'mb-2 mt-0 text-sm font-semibold',
  queueList: 'm-0 flex list-none flex-col gap-2 p-0',
  queueRow: 'flex min-h-6 items-center gap-2 text-sm',
  queueName: 'min-w-0 flex-1 truncate',
  queueStatus: 'text-xs text-[var(--dcf-harness-fg-muted)]',
  queueDismiss:
    'inline-flex min-h-6 min-w-6 items-center justify-center rounded bg-transparent text-[var(--dcf-harness-fg-muted)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  footer:
    'flex items-center justify-between gap-3 border-t border-[var(--dcf-harness-color-border)] p-4',
  footerCount: 'text-sm text-[var(--dcf-harness-fg-muted)]',
  done: 'inline-flex min-h-6 items-center rounded-md bg-[var(--dcf-harness-color-primary)] px-4 py-1 text-sm font-semibold text-[var(--dcf-harness-color-primary-contrast)] outline-none hover:bg-[var(--dcf-harness-color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
} as const satisfies IChatKnowledgeBaseSelectorTheme;
