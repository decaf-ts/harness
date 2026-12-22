/**
 * @module ui/harness/settings/harness-settings-item/theme
 * @description Theme of one settings row.
 */

/**
 * @description Class slots of a settings row
 * @interface IHarnessSettingsItemTheme
 * @property {string} root - Row: full card width, divider below, hidden with a hidden field. One column on narrow
 * screens, except for a switch, which stays beside its label.
 * @property {string} text - Left column: label and helper.
 * @property {string} label - Visible label of the control.
 * @property {string} required - Mark of a required control.
 * @property {string} helper - Helper text, right under the label.
 * @property {string} control - Right column: the control.
 * @memberOf module:ui/harness/settings/harness-settings-item/theme
 */
export interface IHarnessSettingsItemTheme {
  readonly root: string;
  readonly text: string;
  readonly label: string;
  readonly required: string;
  readonly helper: string;
  readonly control: string;
}

/**
 * @description Theme of a settings row
 * @const harnessSettingsItemTheme
 * @type {IHarnessSettingsItemTheme}
 * @memberOf module:ui/harness/settings/harness-settings-item/theme
 */
export const harnessSettingsItemTheme = {
  root: "grid w-full grid-cols-1 items-center gap-x-4 gap-y-2 has-[[role=switch]]:grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] border-b border-[var(--dcf-harness-color-border)] px-6 py-4 has-[[data-testid=field][hidden]]:hidden",
  text: "flex min-w-0 flex-col gap-1",
  label: "text-sm font-medium break-words text-[var(--dcf-harness-fg)]",
  required: "ml-0.5 text-error-600 dark:text-error-400",
  helper: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  control: "flex min-w-0 flex-col justify-center [&>*]:w-full",
} as const satisfies IHarnessSettingsItemTheme;
