/**
 * @module harness-prompt-studio/ui/components/fragments/theme
 * @description Theme of the frozen fragments trail and its popover.
 */

/**
 * @description Class slots of the fragments trail
 * @interface IHarnessPromptStudioFragmentsTheme
 * @property {string} root - the trail wrapper.
 * @property {string} trail - the ordered row of fragment steps.
 * @property {string} step - one fragment step.
 * @property {string} stepActive - the pointed or focused step.
 * @property {string} block - the block name of a step.
 * @property {string} variant - the variant or item name of a step.
 * @property {string} version - the `(vN)` marker.
 * @property {string} popover - the popover with role and frozen text.
 * @property {string} popoverRole - the role chip of the popover.
 * @property {string} popoverText - the frozen resolved text.
 * @property {string} variablePrompt - a marked prompt variable value.
 * @property {string} variableProject - a marked project variable value.
 */
export interface IHarnessPromptStudioFragmentsTheme {
  readonly root: string;
  readonly trail: string;
  readonly step: string;
  readonly stepActive: string;
  readonly block: string;
  readonly variant: string;
  readonly version: string;
  readonly popover: string;
  readonly popoverRole: string;
  readonly popoverText: string;
  readonly variablePrompt: string;
  readonly variableProject: string;
}

/**
 * @description Theme of the fragments trail
 * @const harnessPromptStudioFragmentsTheme
 * @type {IHarnessPromptStudioFragmentsTheme}
 */
export const harnessPromptStudioFragmentsTheme = {
  root: "relative flex min-w-0 flex-col gap-1",
  trail:
    "flex min-w-0 flex-wrap items-center gap-1",
  step: "inline-flex min-w-0 max-w-full items-baseline gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-1.5 py-0.5 text-left text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  stepActive:
    "border-[var(--dcf-harness-color-brand-primary)] bg-[var(--dcf-harness-accent-weak)]",
  block: "min-w-0 truncate font-medium",
  variant: "min-w-0 truncate text-[var(--dcf-harness-fg-muted)]",
  version: "shrink-0 text-[11px] text-[var(--dcf-harness-fg-muted)]",
  popover:
    "z-10 flex max-w-full flex-col gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-2 text-xs text-[var(--dcf-harness-fg)] shadow-theme-sm",
  popoverRole:
    "inline-flex w-fit items-center rounded-sm border border-[var(--dcf-harness-color-border)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--dcf-harness-fg-muted)]",
  popoverText: "m-0 whitespace-pre-wrap break-words text-xs text-[var(--dcf-harness-fg)]",
  variablePrompt:
    "rounded-sm bg-purple-500/15 px-0.5 text-purple-800 underline decoration-purple-500/60 underline-offset-2 dark:bg-purple-400/20 dark:text-purple-200",
  variableProject:
    "rounded-sm bg-blue-500/15 px-0.5 text-blue-800 underline decoration-blue-500/60 underline-offset-2 dark:bg-blue-400/20 dark:text-blue-200",
} as const satisfies IHarnessPromptStudioFragmentsTheme;
