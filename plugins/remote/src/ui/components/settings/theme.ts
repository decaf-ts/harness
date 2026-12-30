/** Class slots of the lines under a settings row. */
export interface IHarnessRemoteSettingsTheme {
  readonly note: string;
  readonly error: string;
}

/** Theme of the lines under a settings row. */
export const remoteSettingsTheme = {
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessRemoteSettingsTheme;
