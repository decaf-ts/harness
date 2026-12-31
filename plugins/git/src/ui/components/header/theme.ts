/**
 * @module harness-git/ui/components/header/theme
 * @description Tailwind class map of the Changes panel header.
 */

/** Class slots of the Changes header. */
export interface IHarnessGitHeaderTheme {
  readonly root: string;
  readonly left: string;
  readonly right: string;
  readonly iconButton: string;
  readonly iconButtonPressed: string;
  readonly branch: string;
  readonly base: string;
  readonly arrow: string;
  readonly branchName: string;
  readonly ahead: string;
  readonly chip: string;
  readonly filter: string;
  readonly commit: string;
  readonly commitLabel: string;
  readonly more: string;
}

export const harnessGitHeaderTheme = {
  root: "flex min-h-9 w-full min-w-0 shrink-0 items-center justify-between gap-1 border-b border-[var(--dcf-harness-color-border)] px-1.5 py-1",
  left: "flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden",
  right: "flex shrink-0 items-center gap-1",
  iconButton:
    "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  iconButtonPressed: "bg-[var(--dcf-harness-interactive-hover)] text-[var(--dcf-harness-fg)]",
  branch:
    "inline-flex h-7 min-w-0 max-w-full shrink cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 text-xs text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  base: "min-w-0 truncate text-[var(--dcf-harness-fg-muted)] @max-[480px]:hidden",
  arrow: "shrink-0 text-[var(--dcf-harness-fg-muted)] @max-[480px]:hidden",
  branchName: "min-w-0 truncate font-medium",
  ahead: "shrink-0 font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  chip: "ml-1 inline-flex shrink-0 items-center rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)] @max-[390px]:hidden",
  filter:
    "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 text-xs text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  commit:
    "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-2 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50 @max-[480px]:px-1.5",
  commitLabel: "@max-[480px]:sr-only",
  more: "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
} as const satisfies IHarnessGitHeaderTheme;
