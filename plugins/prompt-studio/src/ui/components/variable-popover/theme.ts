/**
 * @module harness-prompt-studio/ui/components/variable-popover/theme
 * @description Theme class map and variable scope types of the variable highlight and popover.
 */

/** Scope of a variable: a prompt variable wins over a project variable of the same name. */
export type PromptStudioVariableScope = "prompt" | "project";

/** One variable of a prompt or of its project with its resolved value. */
export interface PromptStudioVariableInfo {
  readonly name: string;
  readonly scope: PromptStudioVariableScope;
  readonly value: string;
}

/** One variable name offered while the person types `{{`. */
export interface PromptStudioVariableOffer {
  readonly name: string;
  readonly scope: PromptStudioVariableScope;
}

/**
 * @description Class slots of the variable popover and the editor highlight classes
 * @interface IHarnessPromptStudioVariablePopoverTheme
 * @property {string} root - the popover panel.
 * @property {string} title - the variable name line.
 * @property {string} scope - scope badge wrap.
 * @property {string} value - the value text and its edit field.
 * @property {string} actions - save and cancel row.
 * @property {string} suggestions - the list of offered variable names.
 * @property {string} suggestion - one offered name.
 * @property {string} error - an edit refusal.
 * @property {string} promptMark - editor decoration of a prompt variable.
 * @property {string} projectMark - editor decoration of a project variable.
 */
export interface IHarnessPromptStudioVariablePopoverTheme {
  readonly root: string;
  readonly title: string;
  readonly scope: string;
  readonly value: string;
  readonly actions: string;
  readonly suggestions: string;
  readonly suggestion: string;
  readonly error: string;
  readonly promptMark: string;
  readonly projectMark: string;
}

export const harnessPromptStudioVariablePopoverTheme = {
  root: "flex w-full min-w-0 flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-2 text-xs text-[var(--dcf-harness-fg)] shadow-lg",
  title: "font-mono text-sm font-medium text-[var(--dcf-harness-fg)]",
  scope: "inline-flex shrink-0 items-center",
  value: "min-w-0 flex-1",
  actions: "flex items-center justify-end gap-2",
  suggestions:
    "flex w-full min-w-0 flex-col gap-0.5 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1 shadow-lg",
  suggestion:
    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
  promptMark:
    "rounded-sm bg-primary-100 text-primary-900 dark:bg-primary-900 dark:text-primary-100",
  projectMark:
    "rounded-sm bg-secondary-light-100 text-secondary-light-900 ring-1 ring-secondary-light-400 dark:bg-secondary-light-900 dark:text-secondary-light-100",
} as const satisfies IHarnessPromptStudioVariablePopoverTheme;
