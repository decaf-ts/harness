/**
 * @module harness-workspaces/ui/components/info-entries/theme
 * @description Class map of the lines the box draws for an entry that has no component.
 */

/** Class slots of the lines. */
export interface IHarnessWorkspacesInfoEntriesTheme {
  /** Line of an entry that is a group of its own. */
  readonly group: string;
}

export const harnessWorkspacesInfoEntriesTheme = {
  group: "border-t border-[var(--dcf-harness-color-border)] py-2.5",
} as const satisfies IHarnessWorkspacesInfoEntriesTheme;
