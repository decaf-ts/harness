/**
 * @module harness-git/ui/components/changes-summary/theme
 * @description Class map of the Changes group.
 */

/** Class slots of the group. */
export interface IHarnessGitChangesSummaryTheme {
  readonly added: string;
  readonly removed: string;
}

export const harnessGitChangesSummaryTheme = {
  added: "text-[var(--dcf-harness-color-text-success)]",
  removed: "text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessGitChangesSummaryTheme;
