/**
 * @module harness-workspaces/ui/components/rename-dialog/theme
 * @description Tailwind class slots of the rename conversation question.
 */

/** Tailwind class slots of the rename conversation question. */
export interface IHarnessWorkspacesRenameDialogTheme {
  readonly field: string;
  readonly error: string;
  readonly status: string;
  readonly actions: string;
}

/** Tailwind classes of the rename conversation question. */
export const harnessWorkspacesRenameDialogTheme = {
  field: 'flex flex-col gap-1.5',
  error: 'm-0 text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-color-text-danger)]',
  status: 'm-0 mt-3 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  actions: 'flex w-full flex-wrap items-center justify-end gap-2',
} as const satisfies IHarnessWorkspacesRenameDialogTheme;
