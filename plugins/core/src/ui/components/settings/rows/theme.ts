/**
 * @module harness-core/ui/components/settings/rows/theme
 * @description Theme of a list of rows in the settings.
 */

/**
 * @description Class slots of a list of rows
 * @interface IHarnessSettingsRowsTheme
 * @property {string} list - Library list: no line after the last settings item.
 * @memberOf module:harness-core/ui/components/settings/rows/theme
 */
export interface IHarnessSettingsRowsTheme {
  readonly list: string;
}

/**
 * @description Theme of a list of rows
 * @const harnessSettingsRowsTheme
 * @type {IHarnessSettingsRowsTheme}
 * @memberOf module:harness-core/ui/components/settings/rows/theme
 */
export const harnessSettingsRowsTheme = {
  list: "min-w-0 [&_[role=listitem]:last-child_[data-testid=settings-item]]:border-b-0",
} as const satisfies IHarnessSettingsRowsTheme;
