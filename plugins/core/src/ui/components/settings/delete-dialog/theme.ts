/**
 * @module harness-core/ui/components/settings/delete-dialog/theme
 * @description Tailwind class map of the question asked before a delete.
 */

/** Class slots of the question; the frame, the title and the body spacing are those of the harness modal. */
export interface IHarnessSettingsDeleteDialogTheme {
  readonly body: string;
  /** Name of the item, as the user wrote it. */
  readonly name: string;
  readonly footer: string;
}

export const harnessSettingsDeleteDialogTheme = {
  body: "m-0",
  name: "mt-3 mb-0 font-semibold break-words",
  footer: "flex w-full flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessSettingsDeleteDialogTheme;
