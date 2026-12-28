/** Class slots of the entry PIN card. */
export interface IHarnessRemoteEntryPinTheme {
  readonly text: string;
  readonly note: string;
  readonly pin: string;
  readonly actions: string;
}

/** Theme of the entry PIN card. */
export const remoteEntryPinTheme = {
  text: "flex flex-col gap-1",
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  pin: "m-0 font-mono text-base text-[var(--dcf-harness-fg)]",
  actions: "flex flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessRemoteEntryPinTheme;
