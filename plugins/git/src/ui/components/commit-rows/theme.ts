/**
 * @module harness-git/ui/components/commit-rows/theme
 * @description Tailwind class map of the commit rows.
 */

/** Class slots of the commit rows. */
export interface IHarnessGitCommitRowsTheme {
  readonly root: string;
  readonly row: string;
  readonly rowSelected: string;
  readonly rails: string;
  readonly rail: readonly string[];
  readonly hash: string;
  readonly body: string;
  readonly subject: string;
  readonly meta: string;
  readonly ref: string;
  readonly refCurrent: string;
  readonly refTag: string;
}

export const harnessGitCommitRowsTheme = {
  root: "flex min-w-0 flex-col",
  row: "flex h-9 w-full min-w-0 cursor-pointer items-center gap-2 bg-transparent pr-2 text-left text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  rowSelected: "bg-[var(--dcf-harness-interactive-hover)]",
  rails: "shrink-0 self-stretch",
  rail: [
    "text-primary-500 dark:text-primary-300",
    "text-emerald-600 dark:text-emerald-400",
    "text-amber-600 dark:text-amber-400",
    "text-sky-600 dark:text-sky-400",
    "text-red-600 dark:text-red-400",
  ],
  hash: "w-14 shrink-0 truncate font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  body: "flex min-w-0 flex-1 flex-col",
  subject: "truncate text-xs",
  meta: "flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  ref: "shrink-0 rounded border border-[var(--dcf-harness-color-border)] px-1",
  refCurrent: "bg-[var(--dcf-harness-interactive-hover)] text-primary-700 dark:text-primary-200",
  refTag: "text-amber-700 dark:text-amber-300",
} as const satisfies IHarnessGitCommitRowsTheme;
