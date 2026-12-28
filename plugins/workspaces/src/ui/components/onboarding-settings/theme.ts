/**
 * @module harness-workspaces/ui/components/onboarding-settings/theme
 * @description Tailwind class slots of the general-settings onboarding step.
 * @summary Controls are styled by the `@decaf-ts/for-angular` kit through their own props; the
 * column, field and helper slots are the ones of the workspace step.
 */
import { onboardingTheme } from "../onboarding/theme";

/**
 * @description Tailwind class slots rendered by the onboarding settings step.
 * @property {string} content - Column of the step content.
 * @property {string} field - Field column: label, control, helper and error.
 * @property {string} modeDescription - Text of the chosen approval mode under the select.
 * @property {string} helper - Muted helper line under a field.
 * @interface IOnboardingSettingsTheme
 * @memberOf module:harness-workspaces/ui/components/onboarding-settings/theme
 */
export interface IOnboardingSettingsTheme {
  readonly content: string;
  readonly field: string;
  readonly modeDescription: string;
  readonly helper: string;
}

/**
 * @description Tailwind classes consumed by the onboarding settings step template.
 * @const onboardingSettingsTheme
 * @type {IOnboardingSettingsTheme}
 * @memberOf module:harness-workspaces/ui/components/onboarding-settings/theme
 */
export const onboardingSettingsTheme = {
  content: onboardingTheme.content,
  field: onboardingTheme.field,
  modeDescription: 'm-0 mt-1 text-xs text-gray-500 dark:text-gray-400',
  helper: onboardingTheme.helper,
} as const satisfies IOnboardingSettingsTheme;
