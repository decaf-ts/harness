/**
 * @module harness-core/ui/components/settings/section/theme
 * @description Theme of a group of settings rows.
 */

/**
 * @description Class slots of a settings section
 * @interface IHarnessSettingsSectionTheme
 * @property {string} rows - Rows: a line between two that show, none after the last. It replaces the line each row
 * draws below itself, because the last row on screen may be followed by hidden ones.
 * @property {string} title - Title above the rows, inside the card inset.
 * @memberOf module:harness-core/ui/components/settings/section/theme
 */
export interface IHarnessSettingsSectionTheme {
  readonly rows: string;
  readonly title: string;
}

/**
 * @description Theme of a settings section
 * @const harnessSettingsSectionTheme
 * @type {IHarnessSettingsSectionTheme}
 * @memberOf module:harness-core/ui/components/settings/section/theme
 */
export const harnessSettingsSectionTheme = {
  rows: "[&_[data-testid=settings-item]]:border-b-0 [&>:not([hidden])~*_[data-testid=settings-item]]:border-t",
  title:
    "m-0 border-b border-[var(--dcf-harness-color-border)] px-6 pt-6 pb-3 text-sm font-semibold text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessSettingsSectionTheme;
