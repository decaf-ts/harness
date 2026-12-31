/**
 * @module harness-git/ui/components/comment-box/theme
 * @description Tailwind class map of the comment box drawn under a diff line.
 */

/** Class slots of the comment box. */
export interface IHarnessGitCommentBoxTheme {
  readonly box: string;
  readonly label: string;
  readonly field: string;
  readonly actions: string;
  readonly action: string;
}

export const harnessGitCommentBoxTheme = {
  box: "flex flex-col gap-1.5 rounded-md border border-[var(--dcf-harness-color-brand-primary)] bg-[var(--dcf-harness-color-bg-elevated)] p-2 text-xs text-[var(--dcf-harness-fg)] focus-within:border-[var(--dcf-harness-color-brand-primary)]",
  label: "text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  field:
    "min-h-12! w-full! resize-y! border-0! bg-transparent! p-0! text-xs! leading-5! text-[var(--dcf-harness-fg)]! outline-hidden! placeholder:text-[var(--dcf-harness-fg-muted)]!",
  actions: "flex items-center justify-end gap-1",
  action:
    "inline-flex size-6 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-40",
} as const satisfies IHarnessGitCommentBoxTheme;
