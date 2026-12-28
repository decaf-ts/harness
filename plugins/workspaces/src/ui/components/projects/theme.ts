/** Class slots of the projects section. */
export interface IHarnessWorkspacesProjectsTheme {
  readonly root: string;
  readonly filters: string;
  readonly search: string;
  readonly sort: string;
  readonly rows: string;
  readonly row: string;
  readonly main: string;
  readonly name: string;
  readonly path: string;
  readonly meta: string;
  readonly menuButton: string;
  readonly state: string;
  readonly stateText: string;
  readonly modalBody: string;
  readonly actions: string;
  readonly error: string;
}

/** Theme of the projects section. */
export const workspacesProjectsTheme = {
  root: "flex w-full flex-col gap-4",
  filters: "flex flex-wrap items-end gap-2",
  search: "min-w-0 flex-1",
  sort: "w-48 shrink-0",
  rows: "m-0 flex list-none flex-col divide-y divide-[var(--dcf-harness-color-border)] p-0",
  row: "flex min-w-0 items-center gap-3 py-3",
  main: "flex min-w-0 flex-1 flex-col gap-0.5",
  name: "m-0 truncate text-sm font-medium text-[var(--dcf-harness-fg)]",
  path: "m-0 truncate font-mono text-xs text-[var(--dcf-harness-fg-muted)]",
  meta: "m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--dcf-harness-fg-muted)]",
  menuButton: "inline-flex size-8 items-center justify-center rounded-md p-0 hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  state: "flex flex-col items-center gap-2 py-8 text-center text-sm text-[var(--dcf-harness-fg-muted)]",
  stateText: "m-0",
  modalBody: "flex flex-col gap-3",
  actions: "flex flex-wrap items-center justify-end gap-2",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessWorkspacesProjectsTheme;
