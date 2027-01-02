/**
 * @module harness-core/ui/components/onboarding-account/theme
 * @description Tailwind class slots of the account onboarding step.
 * @summary Controls are styled by the `@decaf-ts/for-angular` kit through their own props; the
 * column, field, intro and error slots lay out the fields of the optional account.
 */

/**
 * @description Tailwind class slots rendered by the account onboarding step
 * @property {string} content - Column of the step content.
 * @property {string} intro - One line saying what an account gives and what a token does.
 * @property {string} exists - Line telling an account already exists.
 * @property {string} field - Field column: label, control, helper and error.
 * @property {string} error - Failure of the step in the danger tone.
 * @property {string} tokenPanel - Box of the token shown once after creating the account.
 * @property {string} tokenTitle - Title of the token box.
 * @property {string} tokenValue - The token value, monospaced and wrapped.
 * @property {string} tokenHint - Line saying the token is shown only once.
 * @property {string} tokenActions - Row of the copy button; the kit capitalises every word, so `normal-case!` lives on the button slot.
 * @property {string} button - `normal-case!` for the button of the box.
 * @property {string} copied - Confirmation line after copying the token.
 * @interface IOnboardingAccountTheme
 * @memberOf module:harness-core/ui/components/onboarding-account/theme
 */
export interface IOnboardingAccountTheme {
  readonly content: string;
  readonly intro: string;
  readonly exists: string;
  readonly field: string;
  readonly error: string;
  readonly tokenPanel: string;
  readonly tokenTitle: string;
  readonly tokenValue: string;
  readonly tokenHint: string;
  readonly tokenActions: string;
  readonly button: string;
  readonly copied: string;
}

/**
 * @description Tailwind classes consumed by the account onboarding step template
 * @const onboardingAccountTheme
 * @type {IOnboardingAccountTheme}
 * @memberOf module:harness-core/ui/components/onboarding-account/theme
 */
export const onboardingAccountTheme = {
  content: "flex flex-col gap-4",
  intro: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  exists: "m-0 text-sm",
  field: "flex flex-col",
  error: "m-0 text-sm text-[var(--dcf-harness-color-text-danger)]",
  tokenPanel:
    "flex flex-col gap-2 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] p-3",
  tokenTitle: "m-0 text-sm font-medium",
  tokenValue:
    "block overflow-x-auto rounded bg-[var(--dcf-harness-alias-code-bg)] px-2 py-1 font-mono text-xs whitespace-pre-wrap break-all",
  tokenHint: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  tokenActions: "flex flex-wrap items-center gap-2",
  button: "normal-case!",
  copied: "text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IOnboardingAccountTheme;
