/**
 * @module harness-workspaces/ui/components/archive-dialog/theme
 * @description Tailwind class slots of the stop-and-archive confirmation.
 */

/** Tailwind class slots of the stop-and-archive confirmation. */
export interface IHarnessWorkspacesArchiveDialogTheme {
  readonly archiveActivity: string;
  readonly archiveStatus: string;
  readonly archiveError: string;
  readonly archiveActions: string;
}

/** Tailwind classes of the stop-and-archive confirmation. */
export const harnessWorkspacesArchiveDialogTheme = {
  archiveActivity: 'm-0 flex list-disc flex-col gap-1 pl-5 text-sm leading-[calc(var(--dcf-font-size)*22/14)] text-[var(--dcf-harness-fg)]',
  archiveStatus: 'm-0 mt-3 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  archiveError: 'm-0 mt-3 text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-color-text-danger)]',
  archiveActions: 'flex w-full flex-wrap items-center justify-end gap-2',
} as const satisfies IHarnessWorkspacesArchiveDialogTheme;
