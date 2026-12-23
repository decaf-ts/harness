/**
 * @module harness-core/ui/components/settings/rows/theme
 * @description Theme of a list of rows in the settings.
 */

/**
 * @description Class slots of a list of rows
 * @interface IHarnessSettingsRowsTheme
 * @property {string} scroller - Own scroll of the rows. The height has a ceiling in `rem` too, always under the one of the
 * first page, so there is something to scroll in any window. `relative` holds the hidden inputs of the switches, and the
 * scroll padding keeps a focused control off the edge.
 * @property {string} contained - Added while the rows overflow: the end of them does not move the page.
 * @property {string} list - Library list: no line after the last settings item.
 * @memberOf module:harness-core/ui/components/settings/rows/theme
 */
export interface IHarnessSettingsRowsTheme {
  readonly scroller: string;
  readonly contained: string;
  readonly list: string;
}

/**
 * @description Theme of a list of rows
 * @const harnessSettingsRowsTheme
 * @type {IHarnessSettingsRowsTheme}
 * @memberOf module:harness-core/ui/components/settings/rows/theme
 */
export const harnessSettingsRowsTheme = {
  scroller: "relative max-h-[min(60vh,75rem)] scroll-py-4 overflow-x-hidden overflow-y-auto",
  contained: "overscroll-contain",
  list: "min-w-0 [&_[role=listitem]:last-child_[data-testid=settings-item]]:border-b-0",
} as const satisfies IHarnessSettingsRowsTheme;
