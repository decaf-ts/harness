/**
 * @module harness-git/ui/components/worktree-toggle/theme
 * @description Tailwind class slots of the worktree checkbox of a new conversation.
 */
export interface IHarnessGitWorktreeToggleTheme {
  /** Root row around the checkbox and its hidden description. */
  readonly root: string;
  /** Visually hidden description referenced by the checkbox. */
  readonly description: string;
  /**
   * Overrides of the kit checkbox theme: the kit's `boxInput` with the keyboard focus outline in the
   * harness focus token and without the `focus:ring-2`. The size is the kit's.
   */
  readonly checkbox: { readonly boxInput: string };
}

export const harnessGitWorktreeToggleTheme = {
  root: "inline-flex min-w-0 items-center",
  description: "sr-only",
  checkbox: {
    boxInput:
      "w-[calc(var(--dcf-control-height)*5/9)] h-[calc(var(--dcf-control-height)*5/9)] appearance-none cursor-pointer dark:border-gray-400 border border-gray-500 checked:border-transparent rounded-md disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  },
} as const satisfies IHarnessGitWorktreeToggleTheme;
