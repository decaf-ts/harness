/**
 * @module harness-providers/ui/components/pane/theme
 * @description Theme of the header and save notice of a provider.
 */

/**
 * @description Class slots of the provider pane
 * @interface IHarnessProvidersPaneTheme
 * @property {string} root - the block.
 * @property {string} header - name and actions.
 * @property {string} name - the name, as title or input.
 * @property {string} muted - a neutral text.
 * @property {string} success - a text of what worked.
 * @property {string} error - a text of what failed.
 * @property {string} facts - what is known of an installed program.
 * @property {string} commandRow - the command and its copy button.
 * @property {string} code - the command itself.
 * @property {string} rows - the block of an installed program, made of settings rows.
 * @property {string} inset - added to the notices of an installed program, which are not in a row.
 */
export interface IHarnessProvidersPaneTheme {
  readonly root: string;
  readonly header: string;
  readonly name: string;
  readonly muted: string;
  readonly success: string;
  readonly error: string;
  readonly facts: string;
  readonly commandRow: string;
  readonly code: string;
  readonly rows: string;
  readonly inset: string;
}

export const harnessProvidersPaneTheme = {
  root: "flex min-w-0 flex-col gap-2 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex flex-wrap items-center gap-2",
  name: "m-0 min-w-0 flex-1 truncate text-base font-semibold",
  muted: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  success: "m-0 text-xs text-[var(--dcf-harness-color-text-success)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  facts: "m-0 flex list-none flex-col gap-0.5 p-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  commandRow: "flex min-w-0 flex-wrap items-center gap-2",
  code: "min-w-0 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-2 py-1 font-mono text-[length:calc(var(--dcf-font-size)*13/14)] break-all select-all",
  rows: "flex min-w-0 flex-col text-sm text-[var(--dcf-harness-fg)]",
  inset: "px-6 has-[p,ngx-decaf-alert]:py-3",
} as const satisfies IHarnessProvidersPaneTheme;
