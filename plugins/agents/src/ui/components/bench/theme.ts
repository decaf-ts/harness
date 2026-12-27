/**
 * @module harness-agents/ui/components/bench/theme
 * @description Theme of the test window.
 */

/**
 * @description Class slots of the test window
 * @interface IHarnessAgentsBenchTheme
 * @property {string} root - the window content.
 * @property {string} cost - the sentence of the cost, before sending.
 * @property {string} field - the message and its label.
 * @property {string} label - the label of the message.
 * @property {string} input - the message field.
 * @property {string} error - why the test failed.
 * @property {string} result - the answer: label over the box.
 * @property {string} box - the answer in its box: the text, the meta and the reserve.
 * @property {string} output - the text answered.
 * @property {string} meta - provider, model, tokens and cost.
 * @property {string} reserve - the reserve that answered.
 * @property {string} footer - the buttons of the footer.
 */
export interface IHarnessAgentsBenchTheme {
  readonly root: string;
  readonly cost: string;
  readonly field: string;
  readonly label: string;
  readonly input: string;
  readonly error: string;
  readonly result: string;
  readonly box: string;
  readonly output: string;
  readonly meta: string;
  readonly reserve: string;
  readonly footer: string;
}

export const harnessAgentsBenchTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  cost: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  field: "flex flex-col gap-1.5",
  label: "text-sm font-medium",
  input: "w-full",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  result: "flex flex-col gap-1.5",
  box: "flex flex-col gap-1 rounded-md border border-[var(--dcf-harness-color-border)] px-3 py-2",
  output: "m-0 whitespace-pre-wrap text-sm",
  meta: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  reserve: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessAgentsBenchTheme;
