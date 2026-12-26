/**
 * @module harness-workspaces/ui/components/environment/theme
 * @description Class map of the Environment group.
 */

/** Class slots of the group. */
export interface IHarnessWorkspacesEnvironmentTheme {
  readonly rows: string;
  readonly files: string;
  /** A button drawn as a link. */
  readonly plain: string;
}

export const harnessWorkspacesEnvironmentTheme = {
  rows: "flex flex-col gap-1",
  files: "m-0 flex list-none flex-col gap-0.5 p-0",
  plain: "min-w-0 truncate border-0 bg-transparent p-0 text-left",
} as const satisfies IHarnessWorkspacesEnvironmentTheme;
