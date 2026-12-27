/**
 * @module harness-workspaces/ui/components/sidebar/theme
 * @description Tailwind class slots of the Workspace sidebar host and its sessions list.
 */

/** Tailwind class slots of the Workspace sidebar. */
export interface IHarnessWorkspacesSidebarTheme {
  readonly host: string;
  readonly root: string;
  readonly list: string;
}

/** Tailwind classes of the Workspace sidebar. */
export const harnessWorkspacesSidebarTheme = {
  host: 'contents',
  root: 'flex min-h-0 w-full flex-1 flex-col',
  list: 'min-h-0 flex-1',
} as const satisfies IHarnessWorkspacesSidebarTheme;
