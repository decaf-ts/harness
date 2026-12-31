/**
 * @module harness-git/ui/components/find-bar/theme
 * @description Tailwind class map of the Find in changes bar.
 */

/** Class slots of the find bar. */
export interface IHarnessGitFindBarTheme {
  readonly root: string;
  readonly field: string;
  readonly count: string;
  readonly button: string;
  readonly opened: string;
}

export const harnessGitFindBarTheme = {
  root: "absolute right-2 top-2 z-20 flex min-w-[16rem] max-w-[calc(100%-1rem)] flex-col gap-1 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-xs text-[var(--dcf-harness-fg)] shadow-lg",
  field:
    "h-7! min-w-0! flex-1! rounded-md! border-0! bg-[var(--dcf-harness-interactive-hover)]! px-2! text-xs! text-[var(--dcf-harness-fg)]! outline-hidden! placeholder:text-[var(--dcf-harness-fg-muted)]! focus:ring-2! focus:ring-[var(--dcf-harness-alias-border-focus)]!",
  count: "shrink-0 whitespace-nowrap font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  button:
    "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-40",
  opened: "m-0 text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessGitFindBarTheme;
