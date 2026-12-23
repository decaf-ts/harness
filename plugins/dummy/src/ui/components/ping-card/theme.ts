/**
 * @module harness-dummy/ui/components/ping-card/theme
 * @description Tailwind class map of the ping card.
 */
import type { IDummyPingTheme } from "../ping/theme";

export interface IDummyPingCardTheme {
  /** The only row of the card: no line after it. */
  readonly row: string;
  /** The ping panel as the control of the row, which already gives the inset. */
  readonly ping: Partial<IDummyPingTheme>;
}

export const dummyPingCardTheme = {
  row: "border-b-0!",
  ping: { root: "flex flex-col items-end gap-2" },
} as const satisfies IDummyPingCardTheme;
