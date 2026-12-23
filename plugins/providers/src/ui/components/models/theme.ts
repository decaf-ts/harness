/** Class slots of the Models section of the provider form: a list edited in place. */
export interface IHarnessProvidersModelsTheme {
  readonly root: string;
  readonly body: string;
  readonly actions: string;
  readonly list: string;
  readonly row: string;
  readonly field: string;
  readonly notice: string;
  readonly error: string;
}

/** Tailwind classes of the Models section. */
export const harnessProvidersModelsTheme = {
  root: "block border-b border-[var(--dcf-harness-color-border)]",
  body: "flex min-w-0 flex-col gap-3 px-6 py-4",
  actions: "flex flex-wrap items-center justify-between gap-2",
  list: "m-0 flex list-none flex-col gap-3 p-0",
  row: "grid grid-cols-1 items-end gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] p-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]",
  field: "flex min-w-0 flex-col gap-1",
  notice: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessProvidersModelsTheme;
