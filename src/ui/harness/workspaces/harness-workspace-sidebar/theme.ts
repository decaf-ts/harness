/**
 * @module harness-ui/workspaces/harness-workspace-sidebar/theme
 * @description Tailwind class map of the Workspace sidebar (sessions list host).
 */
export interface IHarnessWorkspaceSidebarTheme {
  readonly root: string;
  readonly list: string;
}

export const harnessWorkspaceSidebarTheme = {
  // Leaves enough menu body height for the three-row workspace footer (theme, settings, logout):
  // the library caps the footer at 50% of the menu body, so the list cap must leave ~25rem.
  root: 'flex max-h-[calc(100dvh_-_25rem)] min-h-0 w-full flex-col',
  list: 'min-h-0 flex-1',
} as const satisfies IHarnessWorkspaceSidebarTheme;
