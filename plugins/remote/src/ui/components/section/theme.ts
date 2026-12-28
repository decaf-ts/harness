/** Class slots of the column of alerts and cards. */
export interface IHarnessRemoteSectionTheme {
  readonly cards: string;
  readonly line: string;
  readonly link: string;
  readonly command: string;
  readonly code: string;
  readonly installRow: string;
  readonly install: string;
  readonly leave: string;
  readonly note: string;
  readonly error: string;
}

/** Theme of the column of alerts and cards. */
export const remoteSectionTheme = {
  cards: "flex w-full flex-col gap-6",
  line: "m-0 break-words",
  link: "underline",
  command: "flex flex-wrap items-center gap-2",
  code: "break-words font-mono",
  installRow: "flex flex-wrap items-center gap-2",
  install: "flex flex-col gap-2",
  leave: "flex flex-wrap items-center justify-end gap-3 px-6 py-4",
  note: "m-0 mr-auto text-xs text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessRemoteSectionTheme;
