/**
 * @module harness-ui/workspaces/harness-workspace-topbar/theme
 * @description Tailwind class map of the Workspace top tab bar.
 */
export interface IHarnessWorkspaceTopbarTheme {
  readonly root: string;
  readonly tabsRow: string;
  readonly tabHost: string;
  readonly action: string;
}

export const harnessWorkspaceTopbarTheme = {
  root: 'flex min-w-0 flex-1 items-center border-b border-gray-200 dark:border-white/[0.07]',
  tabsRow: 'flex min-w-0 flex-1 items-center gap-1',
  tabHost: 'min-w-0 flex-1 [&_[role=tablist]]:border-b-0',
  action:
    'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-gray-500 outline-none hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white',
} as const satisfies IHarnessWorkspaceTopbarTheme;
