/**
 * @module harness-providers/cli/ui/components/quota/theme
 * @description Theme of the profiles and the quota of a CLI.
 */

/**
 * @description Class slots of the profiles and the quota
 * @interface IHarnessProvidersQuotaTheme
 * @property {string} root - the block.
 * @property {string} title - the title over the rows of the profiles.
 * @property {string} list - the profiles.
 * @property {string} who - what is known of a profile or a window, under its name.
 * @property {string} muted - a neutral text.
 * @property {string} code - a command.
 * @property {string} field - a control and its button.
 * @property {string} grow - a control that takes the free width.
 * @property {string} error - a text of what failed.
 * @property {string} inset - the padding of a text that is not in a settings row.
 */
export interface IHarnessProvidersQuotaTheme {
  readonly root: string;
  readonly title: string;
  readonly list: string;
  readonly who: string;
  readonly muted: string;
  readonly code: string;
  readonly field: string;
  readonly grow: string;
  readonly error: string;
  readonly inset: string;
}

export const harnessProvidersQuotaTheme = {
  root: "flex min-w-0 flex-col text-sm text-[var(--dcf-harness-fg)]",
  title:
    "m-0 border-b border-[var(--dcf-harness-color-border)] px-6 pt-6 pb-3 text-sm font-semibold text-[var(--dcf-harness-fg-muted)]",
  list: "m-0 flex list-none flex-col p-0",
  who: "flex min-w-0 flex-col text-xs text-[var(--dcf-harness-fg-muted)]",
  muted: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  code: "min-w-0 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-2 py-1 font-mono text-[length:calc(var(--dcf-font-size)*13/14)] break-all select-all",
  field: "flex w-full min-w-0 flex-wrap items-center gap-2",
  grow: "min-w-40 flex-1",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  inset: "px-6 py-2",
} as const satisfies IHarnessProvidersQuotaTheme;
