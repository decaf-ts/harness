/**
 * @module harness-workspaces/ui/components/conversation/theme
 * @description Class map of the Conversation and Cost groups.
 */

/** Class slots of the groups. */
export interface IHarnessWorkspacesConversationTheme {
  readonly rows: string;
  readonly progress: string;
}

export const harnessWorkspacesConversationTheme = {
  rows: "flex flex-col gap-1",
  progress: "w-full",
} as const satisfies IHarnessWorkspacesConversationTheme;
