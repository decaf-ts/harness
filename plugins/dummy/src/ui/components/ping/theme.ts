/**
 * @module harness-dummy/ui/components/ping/theme
 * @description Tailwind class map of the ping panel.
 */
export interface IDummyPingTheme {
  /** Box of the panel. */
  readonly root: string;
  /** Answer of the server, which may have several lines. */
  readonly reply: string;
}

export const dummyPingTheme = {
  root: "flex flex-col items-start gap-3 p-4",
  reply: "text-sm whitespace-pre-line text-[var(--dcf-harness-fg)]",
} as const satisfies IDummyPingTheme;
