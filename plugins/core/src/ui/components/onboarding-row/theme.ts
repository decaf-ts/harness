/**
 * @module harness-core/ui/components/onboarding-row/theme
 * @description Tailwind class map of the Settings row that opens the onboarding window again.
 */

/**
 * @description Tailwind class slots rendered by {@link DcfHarnessOnboardingRowComponent}
 * @property {string} root - Row container: the button stays on the right of the settings item.
 * @interface IHarnessOnboardingRowTheme
 * @memberOf module:harness-core/ui/components/onboarding-row/theme
 */
export interface IHarnessOnboardingRowTheme {
  readonly root: string;
}

/**
 * @description Theme of the onboarding row
 * @const harnessOnboardingRowTheme
 * @type {IHarnessOnboardingRowTheme}
 * @memberOf module:harness-core/ui/components/onboarding-row/theme
 */
export const harnessOnboardingRowTheme = {
  root: "flex min-w-0 items-center justify-end gap-2",
} as const satisfies IHarnessOnboardingRowTheme;
