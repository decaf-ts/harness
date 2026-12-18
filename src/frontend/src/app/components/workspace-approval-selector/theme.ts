/**
 * @module app/components/workspace-approval-selector/theme
 * @description Tailwind class map of the composer approval-mode selector.
 */
export interface IWorkspaceApprovalSelectorTheme {
  readonly root: string;
  readonly trigger: string;
  readonly label: string;
  readonly value: string;
  readonly panel: string;
  readonly item: string;
  readonly itemActive: string;
  readonly itemLabel: string;
}

export const workspaceApprovalSelectorTheme = {
  root: 'relative inline-flex flex-col',
  trigger:
    'inline-flex h-10 items-center gap-1.5 rounded-lg bg-gray-100 px-2 text-xs font-semibold text-gray-700 outline-none hover:bg-gray-200 focus-visible:ring-3 focus-visible:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus-visible:ring-primary-400/30 forced-colors:forced-color-adjust-auto',
  label: 'sr-only',
  value: 'max-w-40 truncate whitespace-nowrap',
  panel:
    'absolute bottom-full right-0 z-40 mb-1 flex w-56 flex-col gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-800',
  item: 'flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-xs font-semibold text-gray-800 outline-none hover:bg-gray-100 focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:text-gray-100 dark:hover:bg-gray-700',
  itemActive:
    'flex w-full items-center justify-between gap-2 rounded-md bg-gray-100 px-2 py-2 text-left text-xs font-semibold text-gray-900 outline-none focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:bg-gray-700 dark:text-white',
  itemLabel: 'truncate',
} as const satisfies IWorkspaceApprovalSelectorTheme;
