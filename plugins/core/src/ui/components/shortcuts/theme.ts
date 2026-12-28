/** Class slots of the keyboard shortcuts section. */
export interface IHarnessShortcutsTheme {
  readonly root: string;
  readonly search: string;
  readonly notice: string;
  readonly state: string;
  readonly card: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly row: string;
  readonly rowMain: string;
  readonly rowTitle: string;
  readonly rowError: string;
  readonly keys: string;
  readonly key: string;
  readonly recording: string;
  readonly actions: string;
  readonly fixed: string;
}

/** Theme of the keyboard shortcuts section. */
export const harnessShortcutsTheme = {
  root: "flex w-full flex-col gap-4",
  search: "w-full max-w-md",
  notice: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  state: "py-8 text-center text-sm text-[var(--dcf-harness-fg-muted)]",
  card: "flex flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] p-4",
  cardHead: "flex min-w-0 items-center gap-2",
  cardTitle: "m-0 min-w-0 flex-1 truncate text-sm font-medium text-[var(--dcf-harness-fg)]",
  row: "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 py-2 sm:flex-nowrap",
  rowMain: "flex min-w-0 flex-1 flex-col gap-0.5",
  rowTitle: "m-0 truncate text-sm text-[var(--dcf-harness-fg)]",
  rowError: "m-0 text-xs text-error-600 dark:text-error-400",
  keys: "flex shrink-0 items-center gap-1",
  key: "inline-flex min-w-6 items-center justify-center rounded border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--dcf-harness-fg)]",
  recording: "text-xs text-[var(--dcf-harness-fg-muted)]",
  actions: "ml-auto flex shrink-0 items-center gap-2",
  fixed: "text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessShortcutsTheme;
