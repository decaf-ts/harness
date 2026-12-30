/**
 * @module harness-git/ui/components/pull-request-button/theme
 * @description Class slots of the pull-request button of the session info box.
 */

/** Class slots of the button row. */
export interface IHarnessGitPullRequestButtonTheme {
  /** The action at the end of the row; its label never wraps. */
  readonly action: string;
}

export const harnessGitPullRequestButtonTheme = {
  action: "shrink-0 whitespace-nowrap",
} as const satisfies IHarnessGitPullRequestButtonTheme;
