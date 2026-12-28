/** Class slots of the about card. */
export interface IHarnessRemoteAboutTheme {
  readonly notice: string;
}

/** Theme of the about card: the smallest text of the settings pages. */
export const remoteAboutTheme = {
  notice: "m-0 px-6 py-4 text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessRemoteAboutTheme;
