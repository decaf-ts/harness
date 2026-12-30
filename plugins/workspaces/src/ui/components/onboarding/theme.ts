/**
 * @module harness-workspaces/ui/components/onboarding/theme
 * @description Tailwind class slots of the first-workspace onboarding step.
 * @summary Controls (inputs, buttons) are styled by the `@decaf-ts/for-angular` kit through their
 * own props; the folder field brings its own class map. This map carries only the layout of the
 * step content.
 */

/**
 * @description Tailwind class slots rendered by the onboarding workspace step.
 * @property {string} content - Column of the step content.
 * @property {string} field - Field column: label, control, helper and error.
 * @interface IOnboardingTheme
 * @memberOf module:harness-workspaces/ui/components/onboarding/theme
 */
export interface IOnboardingTheme {
  readonly content: string;
  readonly field: string;
}

/**
 * @description Tailwind classes consumed by the onboarding workspace step template.
 * @const onboardingTheme
 * @type {IOnboardingTheme}
 * @memberOf module:harness-workspaces/ui/components/onboarding/theme
 */
export const onboardingTheme = {
  content: "flex flex-col gap-4",
  field: "flex flex-col",
} as const satisfies IOnboardingTheme;
