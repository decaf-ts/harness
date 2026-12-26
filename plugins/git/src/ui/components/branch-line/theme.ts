/**
 * @module harness-git/ui/components/branch-line/theme
 * @description Class map of the branch line.
 */

/** Class slots of the line. */
export interface IHarnessGitBranchLineTheme {
  readonly retry: string;
}

export const harnessGitBranchLineTheme = {
  retry: "border-0 bg-transparent p-0",
} as const satisfies IHarnessGitBranchLineTheme;
