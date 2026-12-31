/**
 * @module harness-git/ui/components/commit-dialog/theme
 * @description Tailwind class map of the commit dialog.
 */

/** Class slots of the commit dialog. */
export interface IHarnessGitCommitDialogTheme {
  readonly body: string;
  readonly top: string;
  readonly branch: string;
  readonly branchCurrent: string;
  readonly totals: string;
  readonly added: string;
  readonly removed: string;
  readonly messageWrap: string;
  readonly message: string;
  readonly generate: string;
  readonly row: string;
  readonly rowMeta: string;
  readonly files: string;
  readonly fileRow: string;
  readonly fileName: string;
  readonly fileFolder: string;
  readonly fileMeta: string;
  readonly notice: string;
  readonly error: string;
  readonly hint: string;
}

export const harnessGitCommitDialogTheme = {
  body: "@container flex min-w-0 flex-col gap-3 text-xs text-[var(--dcf-harness-fg)]",
  top: "flex min-w-0 items-center justify-between gap-2",
  branch:
    "inline-flex h-7 min-w-0 max-w-full cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  branchCurrent: "min-w-0 truncate font-medium",
  totals: "inline-flex shrink-0 items-center gap-2 font-mono text-[length:calc(var(--dcf-font-size)*11/14)]",
  added: "text-[var(--dcf-harness-color-text-success)]",
  removed: "text-[var(--dcf-harness-color-text-danger)]",
  messageWrap: "relative flex w-full min-w-0 flex-col",
  message: "w-full min-w-0 pr-9",
  generate:
    "inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50",
  row: "flex min-w-0 items-center justify-between gap-2",
  rowMeta: "shrink-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  files: "flex max-h-60 min-h-0 flex-col gap-0.5 overflow-y-auto rounded-md border border-[var(--dcf-harness-color-border)] p-1",
  fileRow: "flex min-w-0 items-center gap-2",
  fileName: "min-w-0 truncate",
  fileFolder: "min-w-0 truncate text-[var(--dcf-harness-fg-muted)] @max-[390px]:hidden",
  fileMeta: "ml-auto inline-flex shrink-0 items-center gap-1 font-mono text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg-muted)]",
  notice: "text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-[var(--dcf-harness-color-text-danger)]",
  hint:
    "inline-flex shrink-0 items-center rounded border border-current/30 px-1 font-mono text-[length:calc(var(--dcf-font-size)*10/14)] opacity-80",
} as const satisfies IHarnessGitCommitDialogTheme;
