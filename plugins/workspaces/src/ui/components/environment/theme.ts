/**
 * @module harness-workspaces/ui/components/environment/theme
 * @description Class map of the Environment group.
 */

/** Class slots of the group. */
export interface IHarnessWorkspacesEnvironmentTheme {
  readonly rows: string;
}

export const harnessWorkspacesEnvironmentTheme = {
  rows: "flex flex-col gap-1",
} as const satisfies IHarnessWorkspacesEnvironmentTheme;
