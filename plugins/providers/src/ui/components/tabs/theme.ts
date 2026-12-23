/**
 * @module harness-providers/ui/components/tabs/theme
 * @description Theme of the tabs of the providers settings.
 */

/**
 * @description Class slots of the tabs of the providers settings
 * @interface IHarnessProvidersTabsTheme
 * @property {string} panel - the content of a tab.
 * @property {string} title - the title of the page in the tab of another plugin, for screen readers.
 * @property {string} state - the message while a tab loads.
 */
export interface IHarnessProvidersTabsTheme {
  readonly panel: string;
  readonly title: string;
  readonly state: string;
}

/** @const harnessProvidersTabsTheme @type {IHarnessProvidersTabsTheme} */
export const harnessProvidersTabsTheme = {
  panel: "min-w-0 pt-6",
  title: "sr-only",
  state: "flex justify-center p-6",
} as const satisfies IHarnessProvidersTabsTheme;
