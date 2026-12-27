/**
 * @module harness-agents/ui/components/create/theme
 * @description Theme of the window that creates an agent.
 */

/**
 * @description Class slots of the create agent window
 * @interface IHarnessAgentsCreateTheme
 * @property {string} form - the fields, one over the other.
 * @property {string} field - one field with its label and messages.
 * @property {string} input - the control.
 * @property {string} helper - the help under the description.
 * @property {string} error - the refusal of a field, or of the request.
 * @property {string} footer - the buttons of the footer.
 */
export interface IHarnessAgentsCreateTheme {
  readonly form: string;
  readonly field: string;
  readonly input: string;
  readonly helper: string;
  readonly error: string;
  readonly footer: string;
}

export const harnessAgentsCreateTheme = {
  form: "flex flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  field: "flex flex-col gap-1",
  input: "w-full",
  helper: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessAgentsCreateTheme;
