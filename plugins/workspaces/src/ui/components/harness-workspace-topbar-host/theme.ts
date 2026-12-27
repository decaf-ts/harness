/**
 * @module harness-workspaces/ui/components/harness-workspace-topbar-host/theme
 * @description Tailwind class map of the Workspace topbar host.
 */
export interface IHarnessWorkspaceTopbarHostTheme {
  readonly root: string;
}

export const harnessWorkspaceTopbarHostTheme = {
  root: 'contents',
} as const satisfies IHarnessWorkspaceTopbarHostTheme;
