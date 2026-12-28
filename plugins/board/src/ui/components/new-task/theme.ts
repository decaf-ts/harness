/**
 * @module harness-board/ui/components/new-task/theme
 * @description Theme of the window that creates a task on the board.
 */

/**
 * @description Class slots of the new-task window
 * @interface IHarnessBoardNewTaskTheme
 * @property {string} form - the fields, one over the other.
 * @property {string} field - one field with its label and messages.
 * @property {string} input - the control.
 * @property {string} error - the refusal of a field, or of the request.
 * @property {string} footer - the buttons of the footer.
 */
export interface IHarnessBoardNewTaskTheme {
  readonly form: string;
  readonly field: string;
  readonly input: string;
  readonly error: string;
  readonly footer: string;
}

export const harnessBoardNewTaskTheme = {
  form: "flex flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  field: "flex flex-col gap-1",
  input: "w-full",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessBoardNewTaskTheme;
