/**
 * @module harness-dummy/ui/components/notes/theme
 * @description Tailwind class map of the card of the notes.
 */
export interface IDummyNotesTheme {
  /** What is not a row: the wait and the failure. The card gives no inset. */
  readonly state: string;
}

export const dummyNotesTheme = {
  state: "px-6 py-4",
} as const satisfies IDummyNotesTheme;
