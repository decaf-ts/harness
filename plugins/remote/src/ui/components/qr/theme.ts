/** Class slots of the connection card. */
export interface IHarnessRemoteQrTheme {
  readonly block: string;
  readonly row: string;
  readonly actions: string;
  readonly qrActions: string;
  readonly drawing: string;
  readonly note: string;
  readonly time: string;
}

/**
 * Theme of the connection card. The drawing is fluid and centred: the white ground is the quiet zone of the
 * barcode itself, rounded like the cards of the kit, and the SVG keeps its square proportion inside the card.
 * The address row and its Copy keep the row look of the settings card; only the QR block is centred.
 */
export const remoteQrTheme = {
  block: "flex flex-col items-center gap-3 px-6 py-4",
  row: "flex justify-end px-6 py-4",
  actions: "flex flex-wrap items-center justify-end gap-2",
  qrActions: "flex flex-wrap items-center justify-center gap-2",
  drawing: "mx-auto w-full max-w-[15rem] [&_svg]:block [&_svg]:h-auto [&_svg]:w-full [&_svg]:rounded-lg",
  note: "m-0 text-xs break-words text-[var(--dcf-harness-fg-muted)]",
  time: "m-0 text-center text-xs break-words text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessRemoteQrTheme;
