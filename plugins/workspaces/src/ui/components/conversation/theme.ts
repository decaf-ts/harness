/**
 * @module harness-workspaces/ui/components/conversation/theme
 * @description Class map of the Conversation and Cost groups.
 */

/** Class slots of the groups. */
export interface IHarnessWorkspacesConversationTheme {
  readonly rows: string;
  readonly label: string;
  readonly number: string;
  readonly progress: string;
}

export const harnessWorkspacesConversationTheme = {
  rows: "flex flex-col gap-1",
  // A long provider name is cut with an ellipsis before the number.
  label: "min-w-0 flex-1 truncate text-[var(--dcf-harness-fg-muted)]",
  number: "shrink-0 text-right text-[var(--dcf-harness-fg)]",
  progress: "w-full",
} as const satisfies IHarnessWorkspacesConversationTheme;
