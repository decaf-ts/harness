/**
 * @module harness-workspaces/ui/components/harness-workspace-topbar/theme
 * @description Tailwind class map of the Workspace top tab bar.
 */
export interface IHarnessWorkspaceTopbarTheme {
  readonly root: string;
  readonly tabsRow: string;
  readonly tabHost: string;
  readonly actions: string;
  readonly action: string;
}

export const harnessWorkspaceTopbarTheme = {
  root: 'flex h-[var(--dcf-harness-size-session-topbar)] min-w-0 flex-1 items-center border-b border-[var(--dcf-harness-color-border)]',
  tabsRow: 'flex min-w-0 flex-1 items-center gap-1',
  tabHost: 'min-w-0 [&_[role=tablist]]:border-b-0',
  actions: 'ms-auto flex shrink-0 items-center empty:hidden',
  action:
    'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-alias-border-focus)]',
} as const satisfies IHarnessWorkspaceTopbarTheme;
