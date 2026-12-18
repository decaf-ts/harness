/**
 * @module app/components/workspace-sidebar/theme
 * @description Tailwind class map of the Workspace sidebar (project selector and sessions list).
 */
export interface IWorkspaceSidebarTheme {
  readonly root: string;
  readonly selector: string;
  readonly trigger: string;
  readonly selectorValue: string;
  readonly panel: string;
  readonly item: string;
  readonly itemActive: string;
  readonly itemLabel: string;
  readonly search: string;
  readonly scroll: string;
  readonly groupHeader: string;
  readonly groupTitle: string;
  readonly newButton: string;
  readonly session: string;
  readonly sessionActive: string;
  readonly sessionTitle: string;
  readonly sessionTime: string;
  readonly state: string;
  readonly emptyState: string;
  readonly muted: string;
}

export const workspaceSidebarTheme = {
  root: 'flex max-h-[calc(100dvh_-_10rem)] min-h-0 w-full flex-col',
  selector: 'relative px-3 pt-3',
  trigger:
    'flex h-10 w-full items-center gap-2 rounded-lg bg-gray-100 px-3 text-sm font-semibold text-gray-700 outline-none hover:bg-gray-200 focus-visible:ring-3 focus-visible:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus-visible:ring-primary-400/30 forced-colors:forced-color-adjust-auto',
  selectorValue: 'min-w-0 flex-1 truncate text-left',
  panel:
    'absolute left-3 right-3 top-full z-40 mt-1 flex max-h-72 flex-col gap-1 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-800',
  item: 'flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-xs font-semibold text-gray-800 outline-none hover:bg-gray-100 focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:text-gray-100 dark:hover:bg-gray-700',
  itemActive:
    'flex w-full items-center justify-between gap-2 rounded-md bg-gray-100 px-2 py-2 text-left text-xs font-semibold text-gray-900 outline-none focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:bg-gray-700 dark:text-white',
  itemLabel: 'truncate',
  search: 'px-3 pb-2 pt-2',
  scroll: 'flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-3',
  groupHeader: 'flex items-center justify-between px-2 pt-1',
  groupTitle: 'text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400',
  newButton:
    'inline-flex size-8 items-center justify-center rounded-lg text-gray-500 outline-none hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white',
  session:
    'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm text-gray-700 outline-none hover:bg-gray-100 focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:text-gray-200 dark:hover:bg-white/[0.06]',
  sessionActive:
    'flex w-full items-center justify-between gap-2 rounded-lg bg-primary-50 px-2 py-2 text-left text-sm font-medium text-primary-700 outline-none focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:bg-primary-500/[0.12] dark:text-primary-300',
  sessionTitle: 'min-w-0 flex-1 truncate',
  sessionTime: 'shrink-0 text-[11px] text-gray-500 dark:text-gray-400',
  state: 'flex flex-1 items-center justify-center gap-2 p-4 text-sm text-gray-500 dark:text-gray-400',
  emptyState: 'border-0 bg-transparent p-2 shadow-none',
  muted: 'px-2 py-3 text-sm text-gray-500 dark:text-gray-400',
} as const satisfies IWorkspaceSidebarTheme;
