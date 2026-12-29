/** Class slots of the entry PIN card. */
export interface IHarnessRemoteEntryPinTheme {
  readonly actions: string;
  readonly dialog: string;
  readonly dialogActions: string;
  readonly error: string;
}

/** Theme of the entry PIN card. */
export const remoteEntryPinTheme = {
  actions: "flex flex-wrap items-center justify-end gap-2",
  dialog: "flex flex-col gap-4",
  dialogActions: "flex items-center justify-end gap-2",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessRemoteEntryPinTheme;
