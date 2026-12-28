/** Class slots of the connection card. */
export interface IHarnessRemoteQrTheme {
  readonly block: string;
  readonly row: string;
  readonly actions: string;
  readonly drawing: string;
  readonly note: string;
}

/** Theme of the connection card; the drawing keeps a white background in both schemes. */
export const remoteQrTheme = {
  block: "flex flex-col gap-3 px-6 py-4",
  row: "flex justify-end px-6 py-4",
  actions: "flex flex-wrap items-center justify-end gap-2",
  drawing: "h-[200px] min-h-[200px] w-[200px] min-w-[200px] bg-white",
  note: "m-0 text-xs break-words text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessRemoteQrTheme;
