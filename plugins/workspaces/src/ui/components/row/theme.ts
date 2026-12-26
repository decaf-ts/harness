/**
 * @module harness-workspaces/ui/components/row/theme
 * @description Tailwind class slots of one conversation row and of its search result.
 */
import { harnessWorkspaceSessionsListTheme } from "../harness-workspace-sessions-list/theme";

/** Tailwind class slots of one conversation row. */
export interface IHarnessWorkspacesRowTheme {
  readonly sessionRowHost: string;
  readonly rowButtonHost: string;
  readonly sessionRow: string;
  readonly sessionRowSelected: string;
  readonly sessionRowArchived: string;
  readonly rowActions: string;
  readonly sessionStatusSlot: string;
  readonly forkIcon: string;
  readonly statusDot: string;
  readonly statusDotWarning: string;
  readonly statusSpinner: string;
  readonly visuallyHidden: string;
  readonly sessionTitle: string;
  readonly sessionTime: string;
  readonly iconButtonCompact: string;
  readonly searchResultHost: string;
  readonly searchResultRow: string;
  readonly searchResultSelected: string;
  readonly searchResultArchived: string;
  readonly searchResultHeading: string;
  readonly searchResultTitle: string;
  readonly searchResultMeta: string;
}

/** Tailwind classes of one conversation row and of its search result. */
export const harnessWorkspacesRowTheme = {
  sessionRowHost: 'group relative flex w-full min-w-0 items-center',
  rowButtonHost: 'flex min-w-0 flex-1 [&>div]:flex [&>div]:w-full [&>div]:min-w-0',
  sessionRow:
    'flex h-[calc(var(--dcf-control-height)*8/9)] w-full cursor-pointer items-center rounded-lg px-2 text-left text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  sessionRowSelected:
    'flex h-[calc(var(--dcf-control-height)*8/9)] w-full cursor-pointer items-center rounded-lg bg-[var(--dcf-harness-interactive-active)] px-2 text-left text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  sessionRowArchived:
    'flex h-[calc(var(--dcf-control-height)*8/9)] w-full cursor-default items-center rounded-lg px-2 text-left text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  rowActions:
    'relative z-10 hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex data-[menu-open=true]:flex [@media(pointer:coarse)]:flex',
  sessionStatusSlot: 'flex h-5 w-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  forkIcon: 'flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  statusDot: 'inline-block size-1.5 rounded-full bg-current',
  statusDotWarning: 'text-[var(--dcf-harness-color-warning)]',
  statusSpinner:
    'inline-block size-3.5 animate-spin rounded-full border-2 border-[var(--dcf-harness-color-border)] border-t-[var(--dcf-harness-fg-muted)]',
  visuallyHidden: 'sr-only',
  sessionTitle: 'ml-1 mr-1.5 min-w-0 flex-1 truncate',
  sessionTime:
    'shrink-0 text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)] group-hover:hidden group-focus-within:hidden group-data-[menu-open=true]:hidden [@media(pointer:coarse)]:hidden',
  iconButtonCompact: harnessWorkspaceSessionsListTheme.iconButtonCompact,
  searchResultHost: 'group relative flex w-full min-w-0 items-center',
  searchResultRow:
    'flex min-h-12 w-full cursor-pointer flex-col gap-0.5 rounded-lg px-2 py-1 text-left outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchResultSelected:
    'flex min-h-12 w-full cursor-pointer flex-col gap-0.5 rounded-lg bg-[var(--dcf-harness-interactive-active)] px-2 py-1 text-left outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchResultArchived:
    'flex min-h-12 w-full cursor-default flex-col gap-0.5 rounded-lg px-2 py-1 text-left text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchResultHeading: 'flex items-center gap-1',
  searchResultTitle: 'min-w-0 flex-1 truncate text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)]',
  searchResultMeta: 'ml-5 text-xs leading-[calc(var(--dcf-font-size)*17/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IHarnessWorkspacesRowTheme;
