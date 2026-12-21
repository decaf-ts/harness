/**
 * @module harness-ui/workspaces/harness-workspace-inspector/theme
 * @description Tailwind class map of the Workspace right inspector panel.
 */
export interface IHarnessWorkspaceInspectorTheme {
  readonly root: string;
  readonly scroll: string;
  readonly section: string;
  readonly heading: string;
  readonly row: string;
  readonly label: string;
  readonly value: string;
  readonly mono: string;
  readonly muted: string;
  readonly emptyState: string;
  readonly progress: string;
  readonly state: string;
}

export const harnessWorkspaceInspectorTheme = {
  root: 'flex h-full min-h-0 w-full flex-col',
  scroll: 'flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4',
  section: 'flex flex-col gap-2',
  heading: 'mb-1 text-xs',
  row: 'flex items-baseline justify-between gap-3 text-sm',
  label: 'shrink-0 text-[var(--dcf-harness-fg-muted)]',
  value: 'min-w-0 truncate text-right text-[var(--dcf-harness-fg)]',
  mono: 'truncate font-mono text-xs text-[var(--dcf-harness-fg)]',
  muted: 'text-xs text-[var(--dcf-harness-fg-muted)]',
  emptyState: 'border-0 bg-transparent p-0 shadow-none',
  progress: 'w-full',
  state: 'flex items-center justify-center gap-2 py-3 text-sm text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IHarnessWorkspaceInspectorTheme;
