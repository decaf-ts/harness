/**
 * @module ui/harness/settings/harness-settings-tabs/theme
 * @description Theme of the tabs of a settings card.
 */
import type { DcfTabComponent } from "@decaf-ts/for-angular";

/** Theme override accepted by the library tab. */
export type IHarnessSettingsTabsTheme = NonNullable<
  ReturnType<DcfTabComponent["theme"]>
>;

/**
 * @description Library tab slots changed inside a settings card
 * @summary The tab list keeps the card inset and the panels have none, so their rows reach both
 * card edges.
 * @const harnessSettingsTabsTheme
 * @type {IHarnessSettingsTabsTheme}
 * @memberOf module:ui/harness/settings/harness-settings-tabs/theme
 */
export const harnessSettingsTabsTheme = {
  tabList: () =>
    "flex flex-row items-center gap-2 overflow-x-auto overflow-y-clip border-b border-[var(--dcf-harness-color-border)] px-6",
  panel: "min-w-0 flex-1 text-[var(--dcf-harness-fg)]",
} satisfies IHarnessSettingsTabsTheme;
