/**
 * @module harness-git/ui/components/file-row/theme
 * @description Tailwind class map of one file row of the diff list.
 */

/** Class slots of a file row. */
export interface IHarnessGitFileRowTheme {
  readonly root: string;
  readonly rootViewed: string;
  readonly rootActive: string;
  readonly chevron: string;
  readonly nameButton: string;
  readonly icon: string;
  readonly added: string;
  readonly deleted: string;
  readonly neutral: string;
  readonly name: string;
  readonly folder: string;
  /** Old path of a rename, drawn as `← path`. */
  readonly from: string;
  readonly meta: string;
  readonly letter: string;
  readonly counts: string;
  readonly addedCount: string;
  readonly removedCount: string;
  readonly action: string;
  readonly actionPressed: string;
  readonly viewedDot: string;
}

export const harnessGitFileRowTheme = {
  root: "flex h-8 min-w-0 shrink-0 items-center gap-1 bg-[var(--dcf-harness-bg)] px-1.5 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-within:bg-[var(--dcf-harness-interactive-hover)]",
  rootViewed: "opacity-60",
  rootActive: "bg-[var(--dcf-harness-interactive-hover)]",
  chevron:
    "inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  nameButton:
    "flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  icon: "inline-flex shrink-0 items-center text-[var(--dcf-harness-fg-muted)]",
  added: "text-[var(--dcf-harness-color-text-success)]",
  deleted: "text-[var(--dcf-harness-color-text-danger)]",
  neutral: "text-[var(--dcf-harness-fg)]",
  name: "min-w-0 truncate font-medium",
  folder: "min-w-0 truncate text-[var(--dcf-harness-fg-muted)] @max-[390px]:hidden",
  from: "min-w-0 truncate font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  meta: "inline-flex shrink-0 items-center gap-1 font-mono text-[length:calc(var(--dcf-font-size)*11/14)]",
  letter: "font-semibold",
  counts: "inline-flex shrink-0 items-center gap-1",
  addedCount: "text-[var(--dcf-harness-color-text-success)]",
  removedCount: "text-[var(--dcf-harness-color-text-danger)]",
  action:
    "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-40",
  actionPressed: "bg-[var(--dcf-harness-interactive-hover)] text-[var(--dcf-harness-fg)]",
  viewedDot: "inline-block size-3 rounded-full border border-current",
} as const satisfies IHarnessGitFileRowTheme;
