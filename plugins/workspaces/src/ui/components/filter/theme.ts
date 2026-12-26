/**
 * @module harness-workspaces/ui/components/filter/theme
 * @description Tailwind class slots of the view options, the search toggle and the search box.
 */
import { harnessWorkspaceSessionsListTheme } from "../harness-workspace-sessions-list/theme";

/** Tailwind class slots of the filter controls. */
export interface IHarnessWorkspacesFilterTheme {
  readonly iconButton: string;
  readonly searchButton: string;
  readonly searchBox: string;
  readonly searchInput: string;
  readonly searchClear: string;
}

/** Tailwind classes of the filter controls. */
export const harnessWorkspacesFilterTheme = {
  iconButton: harnessWorkspaceSessionsListTheme.iconButton,
  searchButton:
    'inline-flex size-5 items-center justify-center rounded text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50',
  searchBox: 'mx-1 mt-0.5 mb-1.5 flex items-center gap-1',
  searchInput:
    'h-7 min-w-0 flex-1 rounded-md border-[0.5px] border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] focus:border-[var(--dcf-harness-alias-border-focus)] focus:ring-3 focus:ring-[var(--dcf-harness-alias-border-focus)] focus:outline-hidden',
  searchClear:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
} as const satisfies IHarnessWorkspacesFilterTheme;
