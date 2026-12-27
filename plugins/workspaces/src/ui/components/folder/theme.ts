/**
 * @module harness-workspaces/ui/components/folder/theme
 * @description Tailwind class slots of the folder selector and of the group folder header.
 */
import { harnessWorkspaceSessionsListTheme } from "../harness-workspace-sessions-list/theme";

/** Tailwind class slots of the folder header. */
export interface IHarnessWorkspacesFolderTheme {
  readonly folder: string;
  readonly headerTitle: string;
  readonly workspaceSelector: string;
  readonly workspaceTriggerHost: string;
  readonly workspaceTrigger: string;
  readonly selectorChevron: string;
  readonly workspaceMenu: string;
  readonly workspaceSearchWrap: string;
  readonly workspaceSearchIcon: string;
  readonly workspaceSearchField: string;
  readonly workspaceDivider: string;
  readonly workspaceList: string;
  readonly workspaceItem: string;
  readonly workspaceItemLabel: string;
  readonly workspaceItemCheck: string;
  readonly groupToggle: string;
  readonly groupTitle: string;
  readonly groupChevron: string;
  readonly searchEmpty: string;
}

/** Tailwind classes of the folder selector and of the group folder header. */
export const harnessWorkspacesFolderTheme = {
  folder: 'flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  headerTitle: 'min-w-0 flex-1 truncate text-sm leading-[calc(var(--dcf-font-size)*20/14)]',
  workspaceSelector: 'relative flex min-w-0 flex-1 items-center',
  workspaceTriggerHost: 'flex min-w-0 flex-1 [&>div]:flex [&>div]:min-w-0 [&>div]:flex-1',
  workspaceTrigger:
    'flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md bg-transparent px-2 text-left text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  selectorChevron: 'flex size-[14px] shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  workspaceMenu:
    'absolute left-0 right-0 top-full z-40 mt-1 flex max-h-72 flex-col gap-1 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  workspaceSearchWrap: 'relative flex w-full shrink-0 items-center',
  workspaceSearchIcon:
    'pointer-events-none absolute left-2.5 top-1/2 z-10 flex -translate-y-1/2 text-[var(--dcf-harness-fg-muted)]',
  workspaceSearchField:
    'h-9! w-full! rounded-lg! border-0! bg-[var(--dcf-harness-interactive-hover)]! pl-8! pr-3! text-[length:calc(var(--dcf-font-size)*13/14)]! text-[var(--dcf-harness-fg)]! placeholder:text-[var(--dcf-harness-fg-muted)]! shadow-none! focus:ring-2! focus:ring-[var(--dcf-harness-color-brand-primary)]/20! focus:border-0! focus:outline-hidden! dark:bg-[var(--dcf-harness-interactive-hover)]! dark:text-[var(--dcf-harness-fg)]! dark:placeholder:text-[var(--dcf-harness-fg-muted)]! dark:border-0! dark:focus:ring-[var(--dcf-harness-color-brand-primary)]/20!',
  workspaceDivider: 'my-1 h-px w-full shrink-0 bg-[var(--dcf-harness-color-border-overlay)]',
  workspaceList: 'flex min-h-0 flex-1 flex-col overflow-y-auto',
  workspaceItem:
    'flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 text-left text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  workspaceItemLabel: 'min-w-0 flex-1 truncate',
  workspaceItemCheck: 'flex size-[14px] shrink-0 items-center justify-center',
  groupToggle:
    'flex min-w-0 flex-1 cursor-pointer items-center gap-[6px] rounded-md bg-transparent p-0 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  groupTitle: 'min-w-0 flex-1 truncate text-sm leading-[calc(var(--dcf-font-size)*20/14)]',
  groupChevron: 'flex size-[14px] shrink-0 items-center justify-center transition-transform duration-150',
  searchEmpty: harnessWorkspaceSessionsListTheme.searchEmpty,
} as const satisfies IHarnessWorkspacesFolderTheme;
