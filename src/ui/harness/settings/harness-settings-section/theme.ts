/**
 * @module ui/harness/settings/harness-settings-section/theme
 * @description Theme of a group of settings rows.
 */

/**
 * @description Class slots of a settings section
 * @interface IHarnessSettingsSectionTheme
 * @property {string} title - Title above the rows, inside the card inset.
 * @memberOf module:ui/harness/settings/harness-settings-section/theme
 */
export interface IHarnessSettingsSectionTheme {
  readonly title: string;
}

/**
 * @description Theme of a settings section
 * @const harnessSettingsSectionTheme
 * @type {IHarnessSettingsSectionTheme}
 * @memberOf module:ui/harness/settings/harness-settings-section/theme
 */
export const harnessSettingsSectionTheme = {
  title:
    "m-0 border-b border-[var(--dcf-harness-color-border)] px-6 pt-6 pb-3 text-sm font-semibold text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessSettingsSectionTheme;
