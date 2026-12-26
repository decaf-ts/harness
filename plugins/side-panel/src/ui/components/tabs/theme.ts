/**
 * @module harness-side-panel/ui/components/tabs/theme
 * @description Tailwind class map of the Workspace right panel host.
 * @summary Utility-first class slots of the tab strip, the launcher cards and the tab content
 * area. Every colour utility carries its `dark:` pair and uses the palette tokens; no semantic or
 * BEM class names.
 */
export interface IHarnessSidePanelTabsTheme {
  readonly root: string;
  readonly strip: string;
  readonly track: string;
  readonly add: string;
  readonly tabWrap: string;
  readonly tabWrapActive: string;
  readonly tab: string;
  readonly tabTitle: string;
  readonly tabClose: string;
  readonly tabCloseActive: string;
  readonly content: string;
  readonly contentDragging: string;
  readonly panel: string;
  /** Content of a tab while its component loads, or after the load failed. */
  readonly pending: string;
  readonly badge: string;
  readonly divider: string;
  readonly dropHint: string;
  readonly empty: string;
  readonly launcher: string;
  readonly section: string;
  readonly heading: string;
  readonly cards: string;
  readonly card: string;
  readonly cardDisabled: string;
  readonly cardEnable: string;
  readonly cardIcon: string;
  readonly cardText: string;
  readonly cardTitle: string;
  readonly cardDescription: string;
  readonly cardAction: string;
  readonly menu: string;
  readonly recent: string;
  readonly srOnly: string;
  readonly menuItem: string;
}

export const harnessSidePanelTabsTheme = {
  root: 'flex h-full min-h-0 w-full flex-col bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  strip: 'absolute z-[1] flex items-center gap-1 border-b border-[var(--dcf-harness-color-border)] px-2 py-1.5',
  track: 'flex min-w-0 flex-1 items-center gap-1 overflow-x-auto',
  add: 'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  tabWrap:
    'group relative flex shrink-0 items-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)]',
  tabWrapActive: 'group relative flex shrink-0 items-center rounded-lg bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)]',
  tab: 'inline-flex h-8 max-w-40 cursor-pointer items-center gap-1.5 rounded-lg bg-transparent pl-2 text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  tabTitle: 'truncate',
  tabClose:
    'mr-1 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] opacity-0 transition-opacity hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] group-hover:opacity-100 group-focus-within:opacity-100',
  tabCloseActive:
    'mr-1 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] opacity-100 transition-opacity hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  content: 'relative min-h-0 flex-1 overflow-hidden',
  // A frame is another document: it would take the drag events of the pane under it.
  contentDragging: 'relative min-h-0 flex-1 overflow-hidden [&_iframe]:pointer-events-none',
  panel: 'absolute min-h-0 overflow-auto',
  pending: 'flex h-full flex-col items-center justify-center gap-2 p-4 text-sm text-gray-600 dark:text-gray-400',
  badge: 'mr-1 inline-flex min-w-4 items-center justify-center rounded-full bg-[var(--dcf-harness-bg-2)] px-1 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg)]',
  divider: 'absolute z-10',
  dropHint: 'pointer-events-none absolute z-20 bg-[var(--dcf-harness-interactive-active)] opacity-60',
  empty: 'flex h-full flex-col items-center justify-center gap-3 p-4',
  launcher: 'flex h-full min-h-0 flex-col gap-5 overflow-y-auto px-4 py-5',
  section: 'flex flex-col gap-3',
  heading: 'text-sm',
  cards: 'grid grid-cols-1 gap-x-6 gap-y-1',
  card: 'flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border-0 bg-transparent px-2 py-2.5 text-left transition-colors hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  cardDisabled: 'flex w-full min-w-0 cursor-default items-center gap-3 rounded-xl px-2 py-2.5 text-left opacity-60',
  cardEnable:
    'inline-flex shrink-0 cursor-pointer items-center rounded-full bg-[var(--dcf-harness-bg-2)] px-3 py-1 text-xs font-medium text-[var(--dcf-harness-fg)] outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] hover:bg-[var(--dcf-harness-interactive-hover)]',
  cardIcon:
    'flex size-12 shrink-0 items-center justify-center rounded-xl bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg-muted)]',
  cardText: 'flex min-w-0 flex-1 flex-col',
  cardTitle: 'truncate text-sm font-semibold text-[var(--dcf-harness-fg)]',
  cardDescription: 'mt-0.5 truncate text-xs text-[var(--dcf-harness-fg-muted)]',
  cardAction:
    'inline-flex shrink-0 items-center rounded-full bg-[var(--dcf-harness-bg-2)] px-3 py-1 text-xs font-medium text-[var(--dcf-harness-fg)]',
  recent: 'flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left text-sm text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  srOnly: 'sr-only',
  menu: 'fixed z-40 flex w-52 flex-col gap-0.5 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  menuItem: 'flex w-full cursor-pointer items-center rounded-md bg-transparent px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50',
} as const satisfies IHarnessSidePanelTabsTheme;
