/**
 * @module harness-core/ui/components/settings/tabs/theme
 * @description Theme of the tabs of a settings page.
 */
import type { DcfTabComponent } from "@decaf-ts/for-angular";

/** Theme override accepted by the library tab. */
export type IHarnessSettingsTabsTheme = NonNullable<
  ReturnType<DcfTabComponent["theme"]>
>;

/**
 * @description Library tab slots changed in a settings page
 * @summary The tab list and the panels have no inset, so they line up with the edges of the cards.
 * @const harnessSettingsTabsTheme
 * @type {IHarnessSettingsTabsTheme}
 * @memberOf module:harness-core/ui/components/settings/tabs/theme
 */
export const harnessSettingsTabsTheme = {
  tabList: () =>
    "flex flex-row items-center gap-2 overflow-x-auto overflow-y-clip border-b border-[var(--dcf-harness-color-border)]",
  panel: "min-w-0 flex-1 text-[var(--dcf-harness-fg)]",
} satisfies IHarnessSettingsTabsTheme;
