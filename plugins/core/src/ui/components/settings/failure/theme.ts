/**
 * @module harness-core/ui/components/settings/failure/theme
 * @description Tailwind class map of the failure over a settings page.
 */
export interface IHarnessSettingsFailureTheme {
  /** Space between the alert and the page under it. */
  readonly inset: string;
  /** The library alert, with a surface nothing shows through: the page scrolls under it. */
  readonly alert: string;
}

export const harnessSettingsFailureTheme = {
  inset: "pb-4",
  alert: "bg-[var(--dcf-harness-bg-1)]! text-[var(--dcf-harness-fg)]!",
} as const satisfies IHarnessSettingsFailureTheme;
