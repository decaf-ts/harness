/**
 * @module harness-core/ui/components/settings/rows/theme
 * @description Theme of a list of rows in the settings.
 */

/**
 * @description Class slots of a list of rows
 * @interface IHarnessSettingsRowsTheme
 * @property {string} root - Around the list. `relative` holds the hidden inputs of the switches.
 * @property {string} scroller - Box with a scroll of its own, for a list inside a window. Empty by default: the page
 * scrolls. It must give a height and `overflow-y-auto`.
 * @property {string} contained - Added to a box while its rows overflow: the end of them does not move the page.
 * @property {string} list - Library list: no line after the last settings item.
 * @property {string} state - The wait for the next page and its failure, after the rows.
 * @memberOf module:harness-core/ui/components/settings/rows/theme
 */
export interface IHarnessSettingsRowsTheme {
  readonly root: string;
  readonly scroller: string;
  readonly contained: string;
  readonly list: string;
  readonly state: string;
}

/**
 * @description Theme of a list of rows
 * @const harnessSettingsRowsTheme
 * @type {IHarnessSettingsRowsTheme}
 * @memberOf module:harness-core/ui/components/settings/rows/theme
 */
export const harnessSettingsRowsTheme = {
  root: "relative",
  scroller: "",
  contained: "overscroll-contain",
  list: "min-w-0 [&_[role=listitem]:last-child_[data-testid=settings-item]]:border-b-0",
  state: "px-6 py-4",
} as const satisfies IHarnessSettingsRowsTheme;
