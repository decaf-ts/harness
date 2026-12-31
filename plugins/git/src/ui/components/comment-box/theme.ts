/**
 * @module harness-git/ui/components/comment-box/theme
 * @description Tailwind class map of the comment box drawn under a diff line.
 */

/** Class slots of the comment box. */
export interface IHarnessGitCommentBoxTheme {
  readonly box: string;
  readonly label: string;
  readonly row: string;
  readonly field: string;
  readonly actions: string;
  readonly action: string;
  readonly send: string;
}

export const harnessGitCommentBoxTheme = {
  box: "flex flex-col gap-3 rounded-md border border-[var(--dcf-harness-color-border)] px-4 py-3 text-xs text-[var(--dcf-harness-fg)] transition-colors focus-within:border-[var(--dcf-harness-color-brand-primary)] motion-reduce:transition-none",
  label: "text-[length:calc(var(--dcf-font-size)*11/14)] leading-4 text-[var(--dcf-harness-fg-muted)]",
  row: "flex items-end gap-2",
  field:
    "block! w-full! resize-none! border-0! rounded-none! bg-transparent! p-0! text-sm! leading-6! text-[var(--dcf-harness-fg)]! shadow-none! ring-0! outline-none! focus:border-0! focus:shadow-none! focus:ring-0! focus:outline-none! focus-visible:border-0! focus-visible:shadow-none! focus-visible:ring-0! focus-visible:outline-none! disabled:border-0! disabled:shadow-none! disabled:ring-0! disabled:outline-none! placeholder:text-[var(--dcf-harness-fg-muted)]!",
  actions: "flex shrink-0 items-center gap-1",
  action:
    "inline-flex size-6 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed",
  send: "disabled:opacity-40",
} as const satisfies IHarnessGitCommentBoxTheme;
