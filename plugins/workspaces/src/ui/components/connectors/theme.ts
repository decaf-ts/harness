/**
 * @module harness-workspaces/ui/components/connectors/theme
 * @description Class map of the Connectors group.
 */

/** Class slots of the group. */
export interface IHarnessWorkspacesConnectorsTheme {
  readonly list: string;
  readonly failed: string;
  readonly more: string;
}

export const harnessWorkspacesConnectorsTheme = {
  list: "m-0 flex list-none flex-col gap-1 p-0",
  failed: "text-[var(--dcf-harness-color-text-danger)]",
  more: "self-start border-0 bg-transparent p-0",
} as const satisfies IHarnessWorkspacesConnectorsTheme;
