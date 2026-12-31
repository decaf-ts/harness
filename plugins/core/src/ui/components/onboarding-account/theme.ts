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
 * @interface IOnboardingAccountTheme
 * @memberOf module:harness-core/ui/components/onboarding-account/theme
 */
export interface IOnboardingAccountTheme {
  readonly content: string;
  readonly intro: string;
  readonly exists: string;
  readonly field: string;
  readonly error: string;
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
} as const satisfies IOnboardingAccountTheme;
