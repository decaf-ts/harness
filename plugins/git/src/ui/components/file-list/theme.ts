/**
 * @module harness-git/ui/components/file-list/theme
 * @description Tailwind class map of the file list column and its Commits section.
 */

/** Class slots of the file list column. */
export interface IHarnessGitFileListTheme {
  readonly root: string;
  readonly section: string;
  readonly heading: string;
  readonly headingButton: string;
  readonly count: string;
  readonly row: string;
  readonly rowActive: string;
  readonly rowButton: string;
  readonly folderButton: string;
  readonly icon: string;
  readonly name: string;
  readonly added: string;
  readonly deleted: string;
  readonly neutral: string;
  readonly folder: string;
  readonly meta: string;
  readonly letter: string;
  readonly addedCount: string;
  readonly removedCount: string;
  readonly commits: string;
  readonly commitRow: string;
  readonly commitRowActive: string;
  readonly commitSubject: string;
  readonly commitMeta: string;
  readonly ref: string;
  readonly refCurrent: string;
  readonly more: string;
  readonly moreRow: string;
  readonly moreError: string;
  readonly empty: string;
  readonly error: string;
}

export const harnessGitFileListTheme = {
  root: "flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-[var(--dcf-harness-bg)] text-xs text-[var(--dcf-harness-fg)]",
  section: "flex min-h-0 flex-1 flex-col overflow-y-auto",
  heading:
    "flex h-7 shrink-0 items-center justify-between gap-2 px-2 text-[length:calc(var(--dcf-font-size)*10/14)] font-semibold uppercase text-[var(--dcf-harness-fg-muted)]",
  headingButton: "inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 uppercase text-[var(--dcf-harness-fg-muted)] outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  count: "font-mono text-[length:calc(var(--dcf-font-size)*10/14)] normal-case text-[var(--dcf-harness-fg-muted)]",
  row: "flex h-7 w-full min-w-0 shrink-0 items-center border-0 bg-transparent px-2 text-left text-xs text-[var(--dcf-harness-fg)]",
  rowActive: "bg-[var(--dcf-harness-interactive-hover)]",
  rowButton:
    "flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left outline-hidden hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  folderButton: "flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left text-[var(--dcf-harness-fg-muted)] outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  icon: "inline-flex shrink-0 items-center",
  name: "min-w-0 flex-1 truncate",
  added: "text-[var(--dcf-harness-color-text-success)]",
  deleted: "text-[var(--dcf-harness-color-text-danger)]",
  neutral: "text-[var(--dcf-harness-fg)]",
  folder: "pl-4 text-[var(--dcf-harness-fg-muted)]",
  meta: "inline-flex shrink-0 items-center gap-1 font-mono text-[length:calc(var(--dcf-font-size)*10/14)]",
  letter: "font-semibold",
  addedCount: "text-[var(--dcf-harness-color-text-success)]",
  removedCount: "text-[var(--dcf-harness-color-text-danger)]",
  commits: "flex max-h-[45%] min-h-0 shrink-0 flex-col overflow-hidden border-t border-[var(--dcf-harness-color-border)]",
  commitRow:
    "flex min-h-8 w-full min-w-0 shrink-0 cursor-pointer flex-col items-start gap-0 border-0 bg-transparent px-2 py-1 text-left text-xs text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50",
  commitRowActive: "bg-[var(--dcf-harness-interactive-hover)]",
  commitSubject: "w-full truncate",
  commitMeta: "flex w-full min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap font-mono text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg-muted)]",
  ref: "rounded border border-[var(--dcf-harness-color-border)] px-1",
  refCurrent: "text-primary-700 dark:text-primary-200",
  more:
    "m-1 cursor-pointer rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-1 text-xs text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  moreRow:
    "flex items-center justify-center gap-2 px-2 py-1.5 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  moreError: "text-[var(--dcf-harness-color-text-danger)]",
  empty: "m-0 px-2 py-2 text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 px-2 py-2 text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessGitFileListTheme;
