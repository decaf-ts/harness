/**
 * @module harness-core/ui/components/settings/card/theme
 * @description Theme of the settings card.
 */

/**
 * @description Class slots of the settings card
 * @interface IHarnessSettingsCardTheme
 * @property {string} root - Column of the title and the card.
 * @property {string} card - Library card: it must not clip select panels and menus.
 * @property {string} title - Small muted title over the card, aligned with its edge.
 * @property {string} body - Content area. It has no inset: rows reach both card edges.
 * @property {string} state - The wait and the failure, which are not rows and bring the inset of one.
 * @property {string} notice - What the row of the plugin says while the plugin is off.
 * @memberOf module:harness-core/ui/components/settings/card/theme
 */
export interface IHarnessSettingsCardTheme {
  readonly root: string;
  readonly card: string;
  readonly title: string;
  readonly body: string;
  readonly state: string;
  readonly notice: string;
}

/**
 * @description Theme of the settings card
 * @const harnessSettingsCardTheme
 * @type {IHarnessSettingsCardTheme}
 * @memberOf module:harness-core/ui/components/settings/card/theme
 */
export const harnessSettingsCardTheme = {
  root: "flex w-full flex-col gap-3",
  card: "overflow-visible!",
  title: "m-0 text-sm font-medium text-[var(--dcf-harness-fg-muted)]",
  body: "flex w-full flex-col text-sm text-[var(--dcf-harness-fg)]",
  state: "px-6 py-4",
  notice: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessSettingsCardTheme;

/**
 * @description Class that gives a framed section of a layout the surface of the settings card
 * @summary For a frame around several columns, which cannot be a card component. `dcf-card` is the class of the library
 * card, so the application paints both with one rule (`global.scss`); the border and the corner are of the frame.
 * @const harnessSettingsCardSurfaceClass
 * @memberOf module:harness-core/ui/components/settings/card/theme
 */
export const harnessSettingsCardSurfaceClass = "dcf-card shadow-theme-sm";
