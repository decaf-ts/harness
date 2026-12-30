/** Class slots of the requests card. */
export interface IHarnessRemoteRequestsTheme {
  readonly side: string;
  readonly line: string;
  readonly details: string;
  readonly code: string;
}

/** Theme of the requests card. */
export const remoteRequestsTheme = {
  side: "flex min-w-0 flex-wrap items-center justify-end gap-2",
  line: "m-0 px-6 py-4 text-xs text-[var(--dcf-harness-fg-muted)]",
  details: "flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--dcf-harness-fg-muted)]",
  code: "font-mono",
} as const satisfies IHarnessRemoteRequestsTheme;
