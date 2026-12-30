/**
 * @module harness-core/ui/components/settings/switch/theme
 * @description Theme of the switch row of a plugin.
 */

/**
 * @description Class slots of the switch row
 * @interface IHarnessSettingsSwitchTheme
 * @property {string} notice - Text under the label that says whether the plugin is on.
 * @memberOf module:harness-core/ui/components/settings/switch/theme
 */
export interface IHarnessSettingsSwitchTheme {
  readonly notice: string;
}

/**
 * @description Theme of the switch row
 * @const harnessSettingsSwitchTheme
 * @type {IHarnessSettingsSwitchTheme}
 * @memberOf module:harness-core/ui/components/settings/switch/theme
 */
export const harnessSettingsSwitchTheme = {
  notice: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessSettingsSwitchTheme;
