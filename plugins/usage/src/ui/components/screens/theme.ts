/**
 * @module harness-usage/ui/components/screens/theme
 * @description Theme of the usage screens.
 */

/**
 * @description Class slots of the usage screens
 * @interface IHarnessUsageScreensTheme
 * @property {string} root - one screen under the other.
 */
export interface IHarnessUsageScreensTheme {
  readonly root: string;
}

/** @const harnessUsageScreensTheme @type {IHarnessUsageScreensTheme} */
export const harnessUsageScreensTheme = {
  root: "flex min-w-0 flex-col gap-8",
} as const satisfies IHarnessUsageScreensTheme;
