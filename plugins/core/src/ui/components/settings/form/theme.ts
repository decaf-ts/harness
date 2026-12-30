/**
 * @module harness-core/ui/components/settings/form/theme
 * @description Theme of the settings form.
 */

/**
 * @description Class slots of the settings form
 * @interface IHarnessSettingsFormTheme
 * @property {string} form - Form element: one settings row per field.
 * @property {string} actions - Row of the form buttons, inside the card inset, with a line over it.
 * @memberOf module:harness-core/ui/components/settings/form/theme
 */
export interface IHarnessSettingsFormTheme {
  readonly form: string;
  readonly actions: string;
}

/**
 * @description Theme of the settings form
 * @const harnessSettingsFormTheme
 * @type {IHarnessSettingsFormTheme}
 * @memberOf module:harness-core/ui/components/settings/form/theme
 */
export const harnessSettingsFormTheme = {
  form: "flex w-full flex-col",
  actions: "flex flex-wrap items-center justify-end gap-2 border-t border-[var(--dcf-harness-color-border)] px-6 py-4",
} as const satisfies IHarnessSettingsFormTheme;
