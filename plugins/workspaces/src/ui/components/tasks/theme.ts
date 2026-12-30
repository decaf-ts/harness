/**
 * @module harness-workspaces/ui/components/tasks/theme
 * @description Class map of the Background tasks group.
 */

/** Class slots of the group. */
export interface IHarnessWorkspacesTasksTheme {
  readonly list: string;
  readonly row: string;
  readonly name: string;
  readonly stop: string;
  readonly error: string;
}

export const harnessWorkspacesTasksTheme = {
  list: "m-0 flex list-none flex-col gap-1 p-0 outline-hidden",
  row: "flex min-w-0 items-center gap-2",
  name: "min-w-0 flex-1 truncate text-[var(--dcf-harness-fg)]",
  stop: "inline-flex min-h-6 shrink-0 cursor-pointer items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] aria-disabled:cursor-not-allowed aria-disabled:text-[var(--dcf-harness-fg-muted)] aria-disabled:hover:bg-transparent",
  error: "text-xs text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessWorkspacesTasksTheme;
