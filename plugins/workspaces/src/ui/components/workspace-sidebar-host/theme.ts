/**
 * @module harness-workspaces/ui/components/workspace-sidebar-host/theme
 * @description Tailwind class map of the Workspace sidebar host.
 */
export interface IWorkspaceSidebarHostTheme {
  readonly root: string;
}

export const workspaceSidebarHostTheme = {
  root: 'contents',
} as const satisfies IWorkspaceSidebarHostTheme;
