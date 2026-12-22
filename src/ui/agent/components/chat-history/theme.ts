/**
 * @module agent/components/chat-history/theme
 * @description Visual slots for the chat history panel and drawer.
 * @summary Keeps the history shell, header actions, entry list, loading skeletons and the empty
 * state on the local Tailwind palette. The panel/drawer choice lives in
 * {@link IChatHistoryTheme.variant}; the drawer transition classes travel separately in
 * {@link chatHistoryTheme.drawerOpen} and {@link chatHistoryTheme.drawerClosed}.
 */

/**
 * @description Visual slots of the chat history panel.
 * @summary Every slot maps 1:1 to a `theme.*` binding in `chat-history.component.html`. The
 * `variant` slot holds the `panel` and `drawer` container classes, resolved by the component's
 * `elementClass` with the `panel` entry as fallback for unknown variants.
 *
 * @interface IChatHistoryTheme
 * @memberOf module:agent/components/chat-history/theme
 */
export interface IChatHistoryTheme {
  readonly root: string;
  readonly variant: Readonly<Record<'panel' | 'drawer', string>>;
  readonly drawerOpen: string;
  readonly drawerClosed: string;
  readonly backdrop: string;
  readonly header: string;
  readonly title: string;
  readonly headerActions: string;
  readonly newChat: string;
  readonly close: string;
  readonly list: string;
  readonly entry: string;
  readonly skeletonRow: string;
  readonly skeletonAvatar: string;
  readonly skeletonLines: string;
  readonly skeletonLine: string;
  readonly skeletonShort: string;
  readonly status: string;
  readonly empty: string;
  readonly emptyComponent: string;
  readonly more: string;
  readonly loadMore: string;
}

/**
 * @description Tailwind class strings of the chat history panel and drawer.
 * @summary Single palette source for the component template, its skeleton rows, empty state and
 * load-more action. Class strings are asserted slot by slot through the rendered DOM in
 * `chat-history.component.spec.ts`.
 *
 * @const chatHistoryTheme
 * @type {IChatHistoryTheme}
 * @memberOf module:agent/components/chat-history/theme
 */
export const chatHistoryTheme = {
  root: 'dcf-chat-history block min-w-0 border-r border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  variant: {
    panel: 'relative flex h-full w-full flex-col',
    drawer:
      'fixed inset-y-0 left-0 z-50 flex h-dvh w-[min(20rem,86vw)] flex-col shadow-xl transition-transform duration-200 motion-reduce:transition-none forced-colors:border-r-[CanvasText]',
  },
  drawerOpen: 'translate-x-0',
  drawerClosed: '-translate-x-[102%]',
  backdrop: 'fixed inset-0 z-40 bg-[var(--dcf-harness-alias-surface-scrim)]',
  header: 'flex flex-col gap-2 border-b border-[var(--dcf-harness-color-border)] p-4',
  title: 'm-0 text-sm font-semibold text-[var(--dcf-harness-fg)]',
  headerActions: 'flex items-center gap-2',
  newChat:
    'dcf-touch-target flex min-h-11 min-w-11 flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] px-3 text-sm font-semibold text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  close:
    'dcf-touch-target flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--dcf-harness-color-border)] text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  list: 'm-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-2',
  entry: 'block min-w-0',
  skeletonRow: 'flex items-start gap-2 p-2',
  skeletonAvatar:
    'h-8 w-8 shrink-0 animate-pulse rounded-full bg-[var(--dcf-harness-bg-2)] motion-reduce:animate-none',
  skeletonLines: 'flex min-w-0 flex-1 flex-col gap-2 pt-1',
  skeletonLine:
    'h-2 animate-pulse rounded-full bg-[var(--dcf-harness-bg-2)] motion-reduce:animate-none',
  skeletonShort: 'w-1/2',
  status:
    'flex items-center justify-center gap-2 p-3 text-center text-sm text-[var(--dcf-harness-fg-muted)]',
  empty: 'flex flex-1 items-center justify-center p-4 text-center',
  emptyComponent: 'w-full',
  more: 'block min-w-0 pt-2',
  loadMore:
    'dcf-touch-target flex min-h-11 min-w-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 text-sm text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 disabled:opacity-60 forced-colors:focus-visible:outline-[Highlight]',
} as const satisfies IChatHistoryTheme;
