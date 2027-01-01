/**
 * @module harness-prompt-studio/ui/components/details/theme
 * @description Theme of the Details tab of Prompt Studio.
 */

/**
 * @description Class slots of the Details tab
 * @interface IHarnessPromptStudioDetailsTheme
 * @property {string} root - the column.
 * @property {string} facts - the three facts.
 * @property {string} fact - one fact.
 * @property {string} term - label of a fact.
 * @property {string} value - value of a fact.
 * @property {string} cost - one amount of a currency.
 * @property {string} unpriced - note of how many completions have no known price.
 * @property {string} actions - row of the save button.
 */
export interface IHarnessPromptStudioDetailsTheme {
  readonly root: string;
  readonly facts: string;
  readonly fact: string;
  readonly term: string;
  readonly value: string;
  readonly cost: string;
  readonly unpriced: string;
  readonly actions: string;
}

export const harnessPromptStudioDetailsTheme = {
  root: "flex w-full min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  facts: "m-0 grid grid-cols-1 gap-3 sm:grid-cols-3",
  fact: "flex min-w-0 flex-col gap-1",
  term: "text-xs text-[var(--dcf-harness-fg-muted)]",
  value: "m-0 text-sm font-medium text-[var(--dcf-harness-fg)]",
  cost: "mr-2 inline-block",
  unpriced: "block text-xs text-[var(--dcf-harness-fg-muted)]",
  actions: "flex items-center justify-end gap-2",
} as const satisfies IHarnessPromptStudioDetailsTheme;
