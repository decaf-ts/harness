/** Class slots of the worktrees section. */
export interface IHarnessGitWorktreesTheme {
  readonly root: string;
  readonly toolbar: string;
  readonly hint: string;
  readonly link: string;
  readonly rowMain: string;
  readonly path: string;
  readonly meta: string;
  readonly rowActions: string;
  readonly state: string;
  readonly stateText: string;
  readonly modalBody: string;
  readonly list: string;
  readonly actions: string;
}

/** Theme of the worktrees section. */
export const gitWorktreesTheme = {
  root: "flex w-full flex-col gap-4",
  toolbar: "flex flex-wrap items-center justify-between gap-2",
  hint: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  link: "underline",
  rowMain: "flex min-w-0 flex-col gap-0.5",
  path: "truncate font-mono text-xs text-[var(--dcf-harness-fg-muted)]",
  meta: "m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--dcf-harness-fg-muted)]",
  rowActions: "flex shrink-0 flex-wrap items-center justify-end gap-2",
  state: "flex flex-col items-center gap-2 py-8 text-center text-sm text-[var(--dcf-harness-fg-muted)]",
  stateText: "m-0",
  modalBody: "flex flex-col gap-3",
  list: "m-0 flex list-none flex-col gap-1 p-0",
  actions: "flex flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessGitWorktreesTheme;
