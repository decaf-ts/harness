/** Class slots of the state and main action. */
export interface IHarnessRemoteStatusTheme {
  readonly root: string;
  readonly badge: string;
}

/** Theme of the state and main action. */
export const remoteStatusTheme = {
  root: "flex items-center justify-end gap-3",
  badge: "rounded-full border border-[var(--dcf-harness-color-border)] px-3 py-1 text-xs font-medium text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessRemoteStatusTheme;
