/** Class slots of the worktrees section. */
export interface IHarnessGitWorktreesTheme {
  readonly hint: string;
  readonly link: string;
  readonly meta: string;
  readonly list: string;
  readonly text: string;
}

/** Theme of the worktrees section. */
export const gitWorktreesTheme = {
  hint: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  link: "underline",
  meta: "m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--dcf-harness-fg-muted)]",
  list: "m-0 flex list-none flex-col gap-1 p-0",
  text: "m-0",
} as const satisfies IHarnessGitWorktreesTheme;
