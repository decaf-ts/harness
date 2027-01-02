/**
 * @module harness-prompt-studio/ui/components/variables/theme
 * @description Theme of the Variables tab of Prompt Studio.
 */

/**
 * @description Class slots of the Variables tab
 * @interface IHarnessPromptStudioVariablesTheme
 * @property {string} root - the column.
 * @property {string} section - one scope section.
 * @property {string} heading - the section heading.
 * @property {string} rows - the variable rows.
 * @property {string} row - one variable row.
 * @property {string} fieldWrap - the shrinking wrapper around the value control of a row.
 * @property {string} field - classes of the label of the value control of a row.
 * @property {string} readOnlyValue - the read-only value of a project variable.
 * @property {string} note - the empty note.
 * @property {string} link - the link to the project panel.
 */
export interface IHarnessPromptStudioVariablesTheme {
  readonly root: string;
  readonly section: string;
  readonly heading: string;
  readonly rows: string;
  readonly row: string;
  readonly fieldWrap: string;
  readonly field: string;
  readonly readOnlyValue: string;
  readonly note: string;
  readonly link: string;
}

export const harnessPromptStudioVariablesTheme = {
  root: "flex w-full min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  section: "flex w-full min-w-0 flex-col gap-2",
  heading: "m-0 text-sm font-medium text-[var(--dcf-harness-fg)]",
  rows: "flex w-full min-w-0 flex-col gap-2",
  row: "flex w-full min-w-0 items-end gap-2",
  fieldWrap: "min-w-0 flex-1",
  field: "min-w-0 flex-wrap break-words [&_span]:min-w-0 [&_span]:break-words",
  readOnlyValue: "min-w-0 flex-1 break-words text-sm text-[var(--dcf-harness-fg)]",
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  link: "self-start",
} as const satisfies IHarnessPromptStudioVariablesTheme;
