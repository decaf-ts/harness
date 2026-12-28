/** Class slots of the devices group. */
export interface IHarnessRemoteDevicesTheme {
  readonly root: string;
  readonly head: string;
  readonly title: string;
  readonly details: string;
}

/** Theme of the devices group; the title looks as the one of the settings card. */
export const remoteDevicesTheme = {
  root: "flex w-full flex-col gap-3",
  head: "flex flex-wrap items-center justify-between gap-2",
  title: "m-0 text-sm font-medium text-[var(--dcf-harness-fg-muted)]",
  details: "flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessRemoteDevicesTheme;
