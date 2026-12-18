/**
 * @module app/components/workspace-composer/theme
 * @description Tailwind class map of the workspace chat composer component.
 */
export interface IWorkspaceComposerTheme {
  readonly root: string;
}

export const workspaceComposerTheme = {
  root: 'flex w-full flex-col gap-2 pt-2',
} as const satisfies IWorkspaceComposerTheme;
