/**
 * @module ui/harness/settings/harness-settings-card/theme
 * @description Theme of the settings card.
 */

/**
 * @description Class slots of the settings card
 * @interface IHarnessSettingsCardTheme
 * @property {string} card - Library card: it must not clip select panels and menus.
 * @property {string} title - Card title, inside the card inset.
 * @property {string} body - Content area. It has no inset: rows reach both card edges.
 * @memberOf module:ui/harness/settings/harness-settings-card/theme
 */
export interface IHarnessSettingsCardTheme {
  readonly card: string;
  readonly title: string;
  readonly body: string;
}

/**
 * @description Theme of the settings card
 * @const harnessSettingsCardTheme
 * @type {IHarnessSettingsCardTheme}
 * @memberOf module:ui/harness/settings/harness-settings-card/theme
 */
export const harnessSettingsCardTheme = {
  card: "overflow-visible!",
  title: "px-6 pt-6 pb-4",
  body: "flex w-full flex-col text-sm text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessSettingsCardTheme;
