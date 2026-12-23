/**
 * @module harness-providers/ui/components/models/theme
 * @description Theme of the models of a provider.
 */

/**
 * @description Class slots of the models of a provider
 * @interface IHarnessProvidersModelsTheme
 * @property {string} root - the block.
 * @property {string} bar - label and buttons over the list.
 * @property {string} label - a neutral text.
 * @property {string} actions - a row of controls.
 * @property {string} row - one model.
 * @property {string} line - its controls.
 * @property {string} id - its name.
 * @property {string} success - a text of what worked.
 * @property {string} error - a text of what failed.
 * @property {string} footer - the buttons of the window.
 * @property {string} summary - the line that opens the advanced fields.
 */
export interface IHarnessProvidersModelsTheme {
  readonly root: string;
  readonly bar: string;
  readonly label: string;
  readonly actions: string;
  readonly row: string;
  readonly line: string;
  readonly id: string;
  readonly success: string;
  readonly error: string;
  readonly footer: string;
  readonly summary: string;
}

/** Tailwind classes of the models of a provider. */
export const harnessProvidersModelsTheme = {
  root: "flex min-w-0 flex-col gap-2",
  bar: "flex flex-wrap items-center justify-between gap-2",
  label: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  actions: "flex flex-wrap items-center gap-2",
  row: "border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-3 py-1 last:border-b-0",
  line: "flex min-w-0 flex-wrap items-center gap-2",
  id: "min-w-0 flex-1 truncate font-mono text-[length:calc(var(--dcf-font-size)*13/14)]",
  success: "m-0 pb-1 text-xs text-[var(--dcf-harness-color-text-success)]",
  error: "m-0 pb-1 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  footer: "flex w-full flex-wrap items-center justify-end gap-2",
  summary: "cursor-pointer py-2 text-sm text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessProvidersModelsTheme;

/**
 * @description Theme of the models of an installed program, laid out as settings rows
 * @const harnessProvidersProgramModelsTheme
 * @type {Partial<IHarnessProvidersModelsTheme>}
 */
export const harnessProvidersProgramModelsTheme = {
  root: "flex min-w-0 flex-col",
  row: "border-b border-[var(--dcf-harness-color-border)] px-6 py-3 last:border-b-0",
  label: "m-0 px-6 py-2 text-sm text-[var(--dcf-harness-fg-muted)]",
} as const satisfies Partial<IHarnessProvidersModelsTheme>;
