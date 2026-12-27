/**
 * @module harness-workspaces/ui/helpers/session-list-theme
 * @description Class slots shared by the sections of the side menu of the Workspace (Fixadas and Sessões).
 * @summary Kept once so the two sections draw their section header, their empty text and their
 * full-width buttons with the very same classes the list had.
 */

/** Class slots shared by the two sections of the list. */
export interface ISessionListSectionTheme {
  readonly hostFull: string;
  readonly sectionHeader: string;
  readonly sectionHeaderButton: string;
  readonly sectionChevron: string;
  readonly sectionTitle: string;
  readonly emptySection: string;
}

/** Class slots shared by the two sections of the list. */
export const sessionListSectionTheme = {
  hostFull: 'flex w-full min-w-0 [&>div]:flex [&>div]:w-full [&>div]:min-w-0',
  sectionHeader: 'mt-2',
  sectionHeaderButton:
    'flex h-7 w-full items-center gap-[6px] rounded-md px-[10px] text-left text-xs leading-[calc(var(--dcf-font-size)*18/14)] font-medium text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  sectionChevron: 'flex size-[14px] shrink-0 items-center justify-center',
  sectionTitle: 'min-w-0 flex-1 truncate',
  emptySection: 'm-0 py-1.5 pr-3 pl-7 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies ISessionListSectionTheme;
