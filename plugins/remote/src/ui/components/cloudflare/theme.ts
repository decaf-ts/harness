/** Class slots of the Cloudflare card. */
export interface IHarnessRemoteCloudflareTheme {
  readonly side: string;
  readonly block: string;
  readonly heading: string;
  readonly steps: string;
  readonly code: string;
  readonly note: string;
  readonly saved: string;
  readonly error: string;
}

/** Theme of the Cloudflare card. */
export const remoteCloudflareTheme = {
  side: "flex min-w-0 flex-wrap items-center justify-end gap-2",
  block: "flex flex-col gap-2 px-6 py-4",
  heading: "m-0 text-sm font-medium",
  steps: "m-0 list-decimal space-y-1 pl-5 text-sm",
  code: "font-mono break-words",
  note: "m-0 text-xs break-words text-[var(--dcf-harness-fg-muted)]",
  saved: "text-xs text-success-700 dark:text-success-400",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessRemoteCloudflareTheme;
