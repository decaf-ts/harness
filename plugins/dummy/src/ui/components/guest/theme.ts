/**
 * @module harness-dummy/ui/components/guest/theme
 * @description Tailwind class map of the card of another plugin.
 */
export interface IDummyGuestTheme {
  /** What the card shows while its component loads, or when it did not. */
  readonly state: string;
}

export const dummyGuestTheme = {
  state: "px-6 py-4",
} as const satisfies IDummyGuestTheme;
