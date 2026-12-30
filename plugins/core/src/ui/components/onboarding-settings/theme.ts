/**
 * @module harness-core/ui/components/onboarding-settings/theme
 * @description Tailwind class slots of the general-settings onboarding step.
 * @summary Controls are styled by the `@decaf-ts/for-angular` kit through their own props; the
 * column and field slots lay out the folder field, the global folder row and the approval mode.
 */

/**
 * @description Tailwind class slots rendered by the onboarding settings step.
 * @property {string} content - Column of the step content.
 * @property {string} field - Field column: label, control, helper and error.
 * @property {string} modeDescription - Text of the chosen approval mode under the select.
 * @interface IOnboardingSettingsTheme
 * @memberOf module:harness-core/ui/components/onboarding-settings/theme
 */
export interface IOnboardingSettingsTheme {
  readonly content: string;
  readonly field: string;
  readonly modeDescription: string;
}

/**
 * @description Tailwind classes consumed by the onboarding settings step template.
 * @const onboardingSettingsTheme
 * @type {IOnboardingSettingsTheme}
 * @memberOf module:harness-core/ui/components/onboarding-settings/theme
 */
export const onboardingSettingsTheme = {
  content: "flex flex-col gap-4",
  field: "flex flex-col",
  modeDescription: "m-0 mt-1 text-xs text-gray-500 dark:text-gray-400",
} as const satisfies IOnboardingSettingsTheme;
