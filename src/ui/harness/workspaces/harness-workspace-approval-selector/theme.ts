/**
 * @module harness-ui/workspaces/harness-workspace-approval-selector/theme
 * @description Tailwind class map of the composer approval-mode selector.
 */
export interface IHarnessWorkspaceApprovalSelectorTheme {
  readonly root: string;
  readonly trigger: string;
  readonly label: string;
  readonly value: string;
  readonly panel: string;
  readonly item: string;
  readonly itemActive: string;
  readonly itemLabel: string;
}

export const harnessWorkspaceApprovalSelectorTheme = {
  root: 'relative inline-flex flex-col',
  trigger:
    'inline-flex size-9 items-center justify-center rounded-lg text-gray-500 outline-none hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-3 focus-visible:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white',
  label: 'sr-only',
  value: 'sr-only',
  panel:
    'absolute bottom-full left-0 z-40 mb-1 flex w-56 flex-col gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-800',
  item: 'flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-xs font-semibold text-gray-800 outline-none hover:bg-gray-100 focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:text-gray-100 dark:hover:bg-gray-700',
  itemActive:
    'flex w-full items-center justify-between gap-2 rounded-md bg-gray-100 px-2 py-2 text-left text-xs font-semibold text-gray-900 outline-none focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:bg-gray-700 dark:text-white',
  itemLabel: 'truncate',
} as const satisfies IHarnessWorkspaceApprovalSelectorTheme;
