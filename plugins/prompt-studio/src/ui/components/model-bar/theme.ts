/**
 * @module harness-prompt-studio/ui/components/model-bar/theme
 * @description Theme of the Prompt Studio model bar.
 */

/** Keys of the parameters the model bar edits. */
export type PromptStudioParamKey =
  | "maxTokens"
  | "temperature"
  | "topP"
  | "frequencyPenalty"
  | "presencePenalty"
  | "seed"
  | "reasoningEffort"
  | "webSearch"
  | "jsonMode"
  | "stop";

/**
 * @description One parameter edit emitted by the model bar
 * @summary The owner merges the key into its draft; `undefined` removes the parameter. The value
 * is never built from the `params` input, so edits made before the server answers do not overwrite
 * each other.
 * @interface IPromptStudioParamChange
 * @property {PromptStudioParamKey} key - the parameter edited.
 * @property {unknown} value - the new value, or `undefined` to remove the parameter.
 */
export interface IPromptStudioParamChange {
  readonly key: PromptStudioParamKey;
  readonly value: unknown;
}

/**
 * @description Class slots of the model bar
 * @interface IHarnessPromptStudioModelBarTheme
 * @property {string} root - the column.
 * @property {string} model - the model picker row.
 * @property {string} price - the price badges and the cost estimate row.
 * @property {string} chips - the parameter chip row.
 * @property {string} chipWrap - one chip and its panel.
 * @property {string} chip - one parameter chip.
 * @property {string} chipActive - added to a chip that holds a value.
 * @property {string} chipValue - the value text of a chip.
 * @property {string} panel - the body of the parameter dropdown.
 * @property {string} panelRow - one field of the parameter dropdown.
 * @property {string} panelActions - reset row of the parameter dropdown.
 * @property {string} notSent - the row of stored parameters not taken by the model.
 * @property {string} notSentBadge - one stored parameter not sent.
 * @property {string} notice - the JSON mode notice.
 */
export interface IHarnessPromptStudioModelBarTheme {
  readonly root: string;
  readonly model: string;
  readonly price: string;
  readonly chips: string;
  readonly chipWrap: string;
  readonly chip: string;
  readonly chipActive: string;
  readonly chipValue: string;
  readonly panel: string;
  readonly panelRow: string;
  readonly panelActions: string;
  readonly notSent: string;
  readonly notSentBadge: string;
  readonly notice: string;
}

export const harnessPromptStudioModelBarTheme = {
  root: "flex w-full min-w-0 flex-col gap-2 text-sm text-[var(--dcf-harness-fg)]",
  model: "flex min-w-0 flex-wrap items-center gap-2",
  price: "flex min-w-0 flex-wrap items-center gap-2",
  chips: "flex min-w-0 flex-wrap items-center gap-2",
  chipWrap: "relative inline-flex",
  chip: "inline-flex items-center gap-1 rounded-full border border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  chipActive:
    "border-transparent! bg-primary-50 text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-300",
  chipValue: "max-w-32 truncate text-[var(--dcf-harness-fg-muted)]",
  panel:
    "absolute top-full left-0 z-30 mt-1 flex w-64 max-w-[calc(100vw-1rem)] flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-3 shadow-lg",
  panelRow: "flex flex-col gap-1",
  panelActions: "flex items-center justify-end",
  notSent: "flex min-w-0 flex-wrap items-center gap-1",
  notSentBadge: "inline-flex",
  notice: "m-0 rounded-md border border-warning-500/40 bg-warning-500/10 px-2 py-1 text-xs text-warning-700 dark:text-warning-400",
} as const satisfies IHarnessPromptStudioModelBarTheme;

/** Panel selector theme: opens downward, because the model bar sits at the top of the page. */
export const harnessPromptStudioModelBarSelectorTheme = {
  panelPopover:
    "absolute top-full left-0 z-40 mt-1 flex w-64 flex-col gap-1 rounded-[var(--dcf-harness-radius)] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]",
} as const;
