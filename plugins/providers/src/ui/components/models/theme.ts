/** Class slots of the models of a provider. */
export interface IHarnessProvidersModelsTheme {
  readonly root: string;
  readonly bar: string;
  readonly label: string;
  readonly actions: string;
  readonly list: string;
  readonly row: string;
  readonly line: string;
  readonly id: string;
  readonly handle: string;
  readonly empty: string;
  readonly success: string;
  readonly error: string;
  readonly footer: string;
}

/** Tailwind classes of the models of a provider. */
export const harnessProvidersModelsTheme = {
  root: "flex min-w-0 flex-col gap-2",
  bar: "flex flex-wrap items-center justify-between gap-2",
  label: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  actions: "flex flex-wrap items-center gap-2",
  list: "m-0 flex list-none flex-col rounded-lg border border-[var(--dcf-harness-color-border)] p-0",
  row: "border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-3 py-1 last:border-b-0",
  line: "flex min-w-0 flex-wrap items-center gap-2",
  id: "min-w-0 flex-1 truncate font-mono text-[13px]",
  handle: "inline-flex cursor-grab items-center rounded-sm bg-transparent p-1 text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-logo)] disabled:cursor-not-allowed disabled:opacity-50",
  empty: "m-0 flex items-center gap-2 rounded-lg border border-dashed border-[var(--dcf-harness-color-border)] p-3 text-[var(--dcf-harness-fg-muted)]",
  success: "m-0 pb-1 text-xs text-[var(--dcf-harness-color-text-success)]",
  error: "m-0 pb-1 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessProvidersModelsTheme;
