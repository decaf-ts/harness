/**
 * @module harness-core/ui/components/settings/page/theme
 * @description Tailwind class map of the settings page.
 */
export interface IHarnessSettingsPageTheme {
  /** Container of the page. */
  readonly root: string;
  /** What could not be saved: over everything, on screen while the page scrolls, above the cards and under menus and windows. */
  readonly failure: string;
  /** Heading over the cards. */
  readonly title: string;
  /** Heading of a page with tabs, for screen readers only. */
  readonly hiddenTitle: string;
  /** Cards of one tab, one under the other. */
  readonly panel: string;
}

/**
 * Class of a column of cards, with the space between them: the tabs of General, and any component of a layout that draws more than
 * one card.
 */
export const harnessSettingsCardsClass = "flex w-full flex-col gap-6";

export const harnessSettingsPageTheme = {
  root: "flex w-full flex-col text-sm text-[var(--dcf-harness-fg)]",
  failure: "sticky top-0 z-10",
  title: "mb-4!",
  hiddenTitle: "sr-only",
  panel: `${harnessSettingsCardsClass} pt-6`,
} as const satisfies IHarnessSettingsPageTheme;
