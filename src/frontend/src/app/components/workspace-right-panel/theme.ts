/**
 * @module app/components/workspace-right-panel/theme
 * @description Tailwind class map of the Workspace right panel host.
 * @summary Utility-first class slots of the tab strip, the launcher cards and the tab content
 * area. Every colour utility carries its `dark:` pair and uses the palette tokens; no semantic or
 * BEM class names.
 */
export interface IWorkspaceRightPanelTheme {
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
  readonly panel: string;
  readonly empty: string;
  readonly launcher: string;
  readonly section: string;
  readonly heading: string;
  readonly cards: string;
  readonly card: string;
  readonly cardIcon: string;
  readonly cardText: string;
  readonly cardTitle: string;
  readonly cardDescription: string;
  readonly cardAction: string;
}

export const workspaceRightPanelTheme = {
  root: 'flex h-full min-h-0 w-full flex-col bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100',
  strip: 'flex shrink-0 items-center gap-1 border-b border-gray-200 px-2 py-1.5 dark:border-gray-700',
  track: 'flex min-w-0 flex-1 items-center gap-1 overflow-x-auto',
  add: 'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white dark:focus-visible:outline-primary-400',
  tabWrap:
    'group relative flex shrink-0 items-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white',
  tabWrapActive: 'group relative flex shrink-0 items-center rounded-lg bg-gray-100 text-gray-900 dark:bg-white/[0.08] dark:text-white',
  tab: 'inline-flex h-8 max-w-40 cursor-pointer items-center gap-1.5 rounded-lg bg-transparent pl-2 text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  tabTitle: 'truncate',
  tabClose:
    'mr-1 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-gray-500 opacity-0 transition-opacity hover:bg-gray-200 hover:text-gray-900 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-500 group-hover:opacity-100 group-focus-within:opacity-100 dark:text-gray-400 dark:hover:bg-white/[0.1] dark:hover:text-white dark:focus-visible:outline-primary-400',
  tabCloseActive:
    'mr-1 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-gray-500 opacity-100 transition-opacity hover:bg-gray-200 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-500 dark:text-gray-400 dark:hover:bg-white/[0.1] dark:hover:text-white dark:focus-visible:outline-primary-400',
  content: 'relative min-h-0 flex-1 overflow-hidden',
  panel: 'h-full min-h-0 overflow-auto',
  empty: 'flex h-full flex-col items-center justify-center gap-3 p-4',
  launcher: 'flex h-full min-h-0 flex-col gap-5 overflow-y-auto px-4 py-5',
  section: 'flex flex-col gap-3',
  heading: 'text-sm',
  cards: 'grid grid-cols-1 gap-x-6 gap-y-1',
  card: 'flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border-0 bg-transparent px-2 py-2.5 text-left transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  cardIcon:
    'flex size-12 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500 dark:bg-white/[0.06] dark:text-gray-400',
  cardText: 'flex min-w-0 flex-1 flex-col',
  cardTitle: 'truncate text-sm font-semibold text-gray-900 dark:text-white',
  cardDescription: 'mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400',
  cardAction:
    'inline-flex shrink-0 items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700 dark:bg-white/[0.08] dark:text-gray-200',
} as const satisfies IWorkspaceRightPanelTheme;
