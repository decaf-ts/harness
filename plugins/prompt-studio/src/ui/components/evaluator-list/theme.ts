/**
 * @module harness-prompt-studio/ui/components/evaluator-list/theme
 * @description Theme of the Evaluators tab list of Prompt Studio.
 */

/**
 * @description Class slots of the evaluator list
 * @interface IHarnessPromptStudioEvaluatorListTheme
 * @property {string} root - the column.
 * @property {string} empty - the empty state box.
 * @property {string} emptyText - the explanation of the empty state.
 * @property {string} head - the toolbar above the rows.
 * @property {string} rows - the evaluator rows.
 * @property {string} row - one evaluator row.
 * @property {string} icon - the kind icon frame.
 * @property {string} body - the text column of a row.
 * @property {string} titleLine - the name and version line.
 * @property {string} name - the evaluator name.
 * @property {string} version - the config version tag.
 * @property {string} rule - the one-line rule in words.
 * @property {string} description - the evaluator description.
 * @property {string} actions - the controls of a row.
 * @property {string} toggle - the on/off switch wrap.
 * @property {string} control - an icon control of a row.
 * @property {string} notice - the notice shown when the sandbox cannot isolate the network.
 * @property {string} error - the refusal text.
 * @property {string} modalText - the confirmation text of turning an external evaluator on.
 * @property {string} modalUrl - the URL of the external evaluator in its confirmation.
 * @property {string} modalCode - the code box of the code evaluator confirmation.
 */
export interface IHarnessPromptStudioEvaluatorListTheme {
  readonly root: string;
  readonly empty: string;
  readonly emptyText: string;
  readonly head: string;
  readonly rows: string;
  readonly row: string;
  readonly icon: string;
  readonly body: string;
  readonly titleLine: string;
  readonly name: string;
  readonly version: string;
  readonly rule: string;
  readonly description: string;
  readonly actions: string;
  readonly toggle: string;
  readonly control: string;
  readonly notice: string;
  readonly error: string;
  readonly modalText: string;
  readonly modalUrl: string;
  readonly modalCode: string;
}

/**
 * @description Theme of the evaluator list
 * @const harnessPromptStudioEvaluatorListTheme
 * @type {IHarnessPromptStudioEvaluatorListTheme}
 */
export const harnessPromptStudioEvaluatorListTheme = {
  root: "flex w-full min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  empty: "flex flex-col items-start gap-3 rounded-lg border border-dashed border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-4",
  emptyText: "m-0 max-w-prose text-sm text-[var(--dcf-harness-fg-muted)]",
  head: "flex w-full min-w-0 items-center justify-end gap-2",
  rows: "flex w-full min-w-0 flex-col gap-2",
  row: "flex w-full min-w-0 flex-wrap items-center gap-3 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-3",
  icon: "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg)]",
  body: "flex min-w-0 flex-1 basis-48 flex-col gap-0.5",
  titleLine: "flex min-w-0 flex-wrap items-center gap-2",
  name: "min-w-0 truncate font-medium text-[var(--dcf-harness-fg)]",
  version: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  rule: "m-0 min-w-0 break-words text-xs text-[var(--dcf-harness-fg)]",
  description: "m-0 min-w-0 break-words text-xs text-[var(--dcf-harness-fg-muted)]",
  actions: "flex shrink-0 items-center gap-1",
  toggle: "inline-flex items-center",
  control:
    "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  notice: "m-0 rounded-md bg-[var(--dcf-harness-bg-2)] p-2 text-xs text-[var(--dcf-harness-fg)]",
  error: "m-0 text-sm text-error-600 dark:text-error-400",
  modalText: "m-0 text-sm text-[var(--dcf-harness-fg)]",
  modalUrl: "m-0 break-all rounded-md bg-[var(--dcf-harness-bg-2)] px-2 py-1 font-mono text-xs text-[var(--dcf-harness-fg)]",
  modalCode: "max-h-64 w-full min-w-0 overflow-auto rounded-md bg-[var(--dcf-harness-bg-2)] p-2 text-xs",
} as const satisfies IHarnessPromptStudioEvaluatorListTheme;
