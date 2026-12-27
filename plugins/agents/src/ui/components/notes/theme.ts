/**
 * @module harness-agents/ui/components/notes/theme
 * @description Theme of the notes and handoff window.
 */

/**
 * @description Class slots of the notes and handoff window
 * @interface IHarnessAgentsNotesTheme
 * @property {string} form - the two fields, one over the other.
 * @property {string} field - one field with its label and hint.
 * @property {string} hint - what the text does for the agent.
 * @property {string} input - the text area.
 * @property {string} footer - the buttons of the footer.
 */
export interface IHarnessAgentsNotesTheme {
  readonly form: string;
  readonly field: string;
  readonly hint: string;
  readonly input: string;
  readonly footer: string;
}

export const harnessAgentsNotesTheme = {
  form: "flex flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  field: "flex flex-col gap-1",
  hint: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  input: "w-full",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessAgentsNotesTheme;
