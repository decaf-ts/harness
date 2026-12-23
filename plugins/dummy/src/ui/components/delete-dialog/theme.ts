/**
 * @module harness-dummy/ui/components/delete-dialog/theme
 * @description Tailwind class map of the question asked before a delete.
 */

/** Class slots of the question; the frame, the title and the body spacing are those of the harness modal. */
export interface IDummyDeleteDialogTheme {
  readonly body: string;
  /** What is deleted, as the user wrote it. */
  readonly text: string;
  readonly footer: string;
}

export const dummyDeleteDialogTheme = {
  body: "m-0",
  text: "mt-3 mb-0 font-semibold break-words",
  footer: "flex w-full flex-wrap items-center justify-end gap-2",
} as const satisfies IDummyDeleteDialogTheme;
