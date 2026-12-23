/**
 * @module harness-core/ui/components/settings/empty/theme
 * @description Theme of the empty state of a settings card.
 */

/**
 * @description Class slots of the settings empty state
 * @interface IHarnessSettingsEmptyTheme
 * @property {string} card - Card of the library empty state, without border, fill or shadow.
 * @memberOf module:harness-core/ui/components/settings/empty/theme
 */
export interface IHarnessSettingsEmptyTheme {
  readonly card: string;
}

/**
 * @description Theme of the settings empty state
 * @summary `bg-transparent` is what the application styles read to give a card no surface; the `!` form wins over
 * the fill utilities of the library card.
 * @const harnessSettingsEmptyTheme
 * @type {IHarnessSettingsEmptyTheme}
 * @memberOf module:harness-core/ui/components/settings/empty/theme
 */
export const harnessSettingsEmptyTheme = {
  card: "border-0! bg-transparent bg-transparent! shadow-none!",
} as const satisfies IHarnessSettingsEmptyTheme;
