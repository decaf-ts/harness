/**
 * @module harness-core/ui/components/settings/item/theme
 * @description Theme of one settings row.
 */

/**
 * @description Class slots of a settings row
 * @interface IHarnessSettingsItemTheme
 * @property {string} root - Row: full card width, divider below, hidden with a hidden field. One column on narrow
 * screens, except for a switch, which stays beside its label.
 * @property {string} text - Left column: label and helper.
 * @property {string} label - Visible label of the control, without its colour.
 * @property {string} onLabel - Colour of the label.
 * @property {string} offLabel - Colour of the label while the plugin of the page is off: muted, still at WCAG AA (4.5:1).
 * @property {string} required - Mark of a required control.
 * @property {string} helper - Helper text, right under the label.
 * @property {string} control - Right column: the control.
 * @memberOf module:harness-core/ui/components/settings/item/theme
 */
export interface IHarnessSettingsItemTheme {
  readonly root: string;
  readonly text: string;
  readonly label: string;
  readonly onLabel: string;
  readonly offLabel: string;
  readonly required: string;
  readonly helper: string;
  readonly control: string;
}

/**
 * @description Theme of a settings row
 * @const harnessSettingsItemTheme
 * @type {IHarnessSettingsItemTheme}
 * @memberOf module:harness-core/ui/components/settings/item/theme
 */
export const harnessSettingsItemTheme = {
  root: "grid w-full grid-cols-1 items-center gap-x-4 gap-y-2 has-[[role=switch]]:grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] border-b border-[var(--dcf-harness-color-border)] px-6 py-4 has-[[data-testid=field][hidden]]:hidden",
  text: "flex min-w-0 flex-col gap-1",
  label: "text-sm font-medium break-words",
  onLabel: "text-[var(--dcf-harness-fg)]",
  offLabel: "text-[var(--dcf-harness-fg-muted)]",
  required: "ml-0.5 text-error-600 dark:text-error-400",
  helper: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  control: "flex min-w-0 flex-col justify-center [&>*]:w-full",
} as const satisfies IHarnessSettingsItemTheme;

/**
 * @description Theme of an item that is one row of a list: the text takes the width, the buttons and switch of the row
 * stay on the right at their own size. Wrap the rows in a list with `harnessSettingsRowsClass`.
 * @const harnessSettingsRowTheme
 * @type {Partial<IHarnessSettingsItemTheme>}
 * @memberOf module:harness-core/ui/components/settings/item/theme
 */
export const harnessSettingsRowTheme = {
  root: "grid w-full grid-cols-1 items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto] border-b border-[var(--dcf-harness-color-border)] px-6 py-4",
  control: "flex min-w-0 flex-wrap items-center justify-end gap-2",
  // A description of a skill can be very long: two lines in the row, the whole text in the preview.
  helper: `${harnessSettingsItemTheme.helper} line-clamp-2 break-words`,
} as const satisfies Partial<IHarnessSettingsItemTheme>;

/**
 * @description Theme of an item whose control is a field with a button beside it, on one line: the field takes the width.
 * @const harnessSettingsFieldActionTheme
 * @type {Partial<IHarnessSettingsItemTheme>}
 * @memberOf module:harness-core/ui/components/settings/item/theme
 */
export const harnessSettingsFieldActionTheme = {
  root: "grid w-full grid-cols-1 items-center gap-x-4 gap-y-2 sm:grid-cols-2 border-b border-[var(--dcf-harness-color-border)] px-6 py-4",
  control: "flex min-w-0 items-center gap-2 [&>:first-child]:min-w-0 [&>:first-child]:flex-1",
} as const satisfies Partial<IHarnessSettingsItemTheme>;

/** Class of the list around item rows: no line after the last one. */
export const harnessSettingsRowsClass =
  "m-0 flex list-none flex-col p-0 [&>li:last-child_[data-testid=settings-item]]:border-b-0";

/** Class of an icon-only button of the kit in a row: a square. The button is `fill="outline" color="default" size="small"`. */
export const harnessSettingsRowButtonClass = "aspect-square px-0!";
