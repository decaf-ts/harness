/**
 * @module harness-core/ui/components/settings/page/theme
 * @description Tailwind class map of the settings page.
 */
export interface IHarnessSettingsPageTheme {
  /** Container of the page. */
  readonly root: string;
  /** Heading over the cards. */
  readonly title: string;
  /** Heading of a page with tabs, for screen readers only. */
  readonly hiddenTitle: string;
  /** Cards of one tab, one under the other. */
  readonly panel: string;
}

export const harnessSettingsPageTheme = {
  root: "flex w-full flex-col text-sm text-[var(--dcf-harness-fg)]",
  title: "mb-4!",
  hiddenTitle: "sr-only",
  panel: "flex w-full flex-col gap-6 pt-6",
} as const satisfies IHarnessSettingsPageTheme;
