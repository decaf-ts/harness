/**
 * @module harness-prompt-studio/ui/components/cost-estimate/theme
 * @description Theme of the Prompt Studio cost estimate.
 */

/**
 * @description Class slots of the cost estimate
 * @interface IHarnessPromptStudioCostEstimateTheme
 * @property {string} root - the inline trigger wrap.
 * @property {string} trigger - the button that shows the range and opens the breakdown.
 * @property {string} range - the range text of the trigger.
 * @property {string} card - the card inside the breakdown window.
 * @property {string} rows - the breakdown rows.
 * @property {string} row - one breakdown row.
 * @property {string} term - label of a row.
 * @property {string} amount - money value of a row.
 * @property {string} detail - tokens and price of a row.
 * @property {string} notes - the small notes under the breakdown.
 */
export interface IHarnessPromptStudioCostEstimateTheme {
  readonly root: string;
  readonly trigger: string;
  readonly range: string;
  readonly card: string;
  readonly rows: string;
  readonly row: string;
  readonly term: string;
  readonly amount: string;
  readonly detail: string;
  readonly notes: string;
}

export const harnessPromptStudioCostEstimateTheme = {
  root: "inline-flex min-w-0",
  trigger:
    "inline-flex items-center gap-1 rounded-full border border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  range: "font-medium text-[var(--dcf-harness-fg)]",
  card: "w-full",
  rows: "m-0 flex flex-col gap-3",
  row: "flex flex-col gap-0.5",
  term: "text-xs text-[var(--dcf-harness-fg-muted)]",
  amount: "m-0 text-sm font-medium text-[var(--dcf-harness-fg)]",
  detail: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  notes: "mt-3 flex flex-col gap-1 text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessPromptStudioCostEstimateTheme;
