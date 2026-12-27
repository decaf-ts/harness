/**
 * @module harness-workspaces/ui/components/delete-dialog/theme
 * @description Tailwind class slots of the delete conversation question.
 */

/** Tailwind class slots of the delete conversation question. */
export interface IHarnessWorkspacesDeleteDialogTheme {
  readonly activity: string;
  readonly status: string;
  readonly error: string;
  readonly actions: string;
}

/** Tailwind classes of the delete conversation question. */
export const harnessWorkspacesDeleteDialogTheme = {
  activity: 'm-0 flex list-disc flex-col gap-1 pl-5 text-sm leading-[calc(var(--dcf-font-size)*22/14)] text-[var(--dcf-harness-fg)]',
  status: 'm-0 mt-3 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  error: 'm-0 mt-3 text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-color-text-danger)]',
  actions: 'flex w-full flex-wrap items-center justify-end gap-2',
} as const satisfies IHarnessWorkspacesDeleteDialogTheme;
