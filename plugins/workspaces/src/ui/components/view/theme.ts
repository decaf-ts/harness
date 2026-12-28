/**
 * @module harness-workspaces/ui/components/view/theme
 * @description Tailwind class map of the other view of the side menu of the Workspace.
 */
export interface IWorkspacesViewTheme {
  /** Box that takes the height left in the list. */
  readonly root: string;
  /** Centred message shown in place of the component. */
  readonly message: string;
}

export const workspacesViewTheme = {
  root: 'flex min-h-48 w-full flex-1 flex-col',
  message: 'flex flex-1 flex-col items-center justify-center gap-2 p-4 text-sm text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IWorkspacesViewTheme;
