/**
 * @module app/components/workspace-topbar-host/theme
 * @description Tailwind class map of the Workspace topbar host.
 */
export interface IWorkspaceTopbarHostTheme {
  readonly root: string;
}

export const workspaceTopbarHostTheme = {
  root: 'contents',
} as const satisfies IWorkspaceTopbarHostTheme;
