/**
 * @module harness-workspaces/ui/components/bottom/theme
 * @description Tailwind class map of the bottom part of the Workspace page.
 */
export interface IWorkspacesBottomTheme {
  /** Box that fills the shell region. */
  readonly root: string;
  /** Centred message shown in place of the component. */
  readonly message: string;
  /** Link to the settings of a plugin that is off. */
  readonly enable: string;
}

export const workspacesBottomTheme = {
  root: 'h-full min-h-0 w-full',
  message: 'flex h-full flex-col items-center justify-center gap-2 p-4 text-sm text-[var(--dcf-harness-fg-muted)]',
  enable:
    'inline-flex shrink-0 cursor-pointer items-center rounded-full bg-[var(--dcf-harness-bg-2)] px-3 py-1 text-xs font-medium text-[var(--dcf-harness-fg)] outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] hover:bg-[var(--dcf-harness-interactive-hover)]',
} as const satisfies IWorkspacesBottomTheme;
