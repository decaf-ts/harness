/**
 * @module app/components/workspace-sidebar/theme
 * @description Tailwind class map of the Workspace sidebar (sessions list host).
 */
export interface IWorkspaceSidebarTheme {
  readonly root: string;
  readonly list: string;
}

export const workspaceSidebarTheme = {
  root: 'flex max-h-[calc(100dvh_-_10rem)] min-h-0 w-full flex-col',
  list: 'min-h-0 flex-1',
} as const satisfies IWorkspaceSidebarTheme;
