/**
 * @module harness-dummy/ui/components/group/theme
 * @description Tailwind class map of the card of a group of settings.
 */
export interface IDummyGroupTheme {
  /** What is not a row: the wait and the failure. The card gives no inset. */
  readonly state: string;
}

export const dummyGroupTheme = {
  state: "px-6 py-4",
} as const satisfies IDummyGroupTheme;
