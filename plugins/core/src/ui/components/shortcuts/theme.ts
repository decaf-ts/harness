/** Class slots of the keyboard shortcuts section. */
export interface IHarnessShortcutsTheme {
  readonly root: string;
  readonly search: string;
  readonly notice: string;
  readonly state: string;
  readonly pageError: string;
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
  pageError: "m-0 text-sm text-error-600 dark:text-error-400",
  rowError: "m-0 text-xs text-error-600 dark:text-error-400",
  keys: "flex shrink-0 items-center gap-1",
  key: "inline-flex min-w-6 items-center justify-center rounded border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--dcf-harness-fg)]",
  recording: "text-xs text-[var(--dcf-harness-fg-muted)]",
  actions: "flex shrink-0 items-center gap-2",
  fixed: "text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessShortcutsTheme;
