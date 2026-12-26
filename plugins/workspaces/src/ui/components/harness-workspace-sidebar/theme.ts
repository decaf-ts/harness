/**
 * @module harness-workspaces/ui/components/harness-workspace-sidebar/theme
 * @description Tailwind class map of the Workspace sidebar (sessions list host).
 */
export interface IHarnessWorkspaceSidebarTheme {
  readonly root: string;
  readonly list: string;
}

export const harnessWorkspaceSidebarTheme = {
  root: 'flex min-h-0 w-full flex-1 flex-col',
  list: 'min-h-0 flex-1',
} as const satisfies IHarnessWorkspaceSidebarTheme;
