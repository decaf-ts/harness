/**
 * @module harness-dummy/ui/components/ping-card/theme
 * @description Tailwind class map of the ping card.
 */
export interface IDummyPingCardTheme {
  /** Answer of the server, which may have several lines. */
  readonly reply: string;
}

export const dummyPingCardTheme = {
  reply: "m-0 text-xs whitespace-pre-line text-[var(--dcf-harness-fg)]",
} as const satisfies IDummyPingCardTheme;
