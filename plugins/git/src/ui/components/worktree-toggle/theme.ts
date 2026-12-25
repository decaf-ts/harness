/**
 * @module harness-git/ui/components/worktree-toggle/theme
 * @description Tailwind class slots of the worktree checkbox of a new conversation.
 */
export interface IHarnessGitWorktreeToggleTheme {
  /** Root row around the checkbox and its hidden description. */
  readonly root: string;
  /** Visually hidden description referenced by the checkbox. */
  readonly description: string;
}

export const harnessGitWorktreeToggleTheme = {
  root: "inline-flex min-w-0 items-center",
  description: "sr-only",
} as const satisfies IHarnessGitWorktreeToggleTheme;
