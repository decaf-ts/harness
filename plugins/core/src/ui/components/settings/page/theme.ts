/**
 * @module harness-core/ui/components/settings/page/theme
 * @description Tailwind class map of the settings page.
 */
export interface IHarnessSettingsPageTheme {
  /** Container of the card. */
  readonly root: string;
}

export const harnessSettingsPageTheme = {
  root: "flex w-full flex-col text-sm text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessSettingsPageTheme;
