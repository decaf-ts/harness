/**
 * @module app/components/workspace-composer/theme
 * @description Tailwind class map of the workspace chat composer component.
 * Includes the projected composer selector row.
 */
export interface IWorkspaceComposerTheme {
  readonly root: string;
  readonly selectors: string;
}

export const workspaceComposerTheme = {
  root: 'flex w-full flex-col gap-2 pt-2',
  selectors: 'flex flex-wrap items-center justify-end gap-2',
} as const satisfies IWorkspaceComposerTheme;
