/**
 * @module harness-providers/cli/ui/components/quota/theme
 * @description Theme of the profiles and the quota of a CLI.
 */

/**
 * @description Class slots of the profiles and the quota
 * @interface IHarnessProvidersQuotaTheme
 * @property {string} root - the block.
 * @property {string} title - the title of a part.
 * @property {string} list - the profiles.
 * @property {string} profile - one profile.
 * @property {string} line - a row of texts and actions.
 * @property {string} who - the name of a profile and what is known of it.
 * @property {string} name - its name.
 * @property {string} muted - a neutral text.
 * @property {string} code - a command.
 * @property {string} field - a control and its button.
 * @property {string} grow - a control that takes the free width.
 * @property {string} window - one window of the quota.
 * @property {string} error - a text of what failed.
 */
export interface IHarnessProvidersQuotaTheme {
  readonly root: string;
  readonly title: string;
  readonly list: string;
  readonly profile: string;
  readonly line: string;
  readonly who: string;
  readonly name: string;
  readonly muted: string;
  readonly code: string;
  readonly field: string;
  readonly grow: string;
  readonly window: string;
  readonly error: string;
}

export const harnessProvidersQuotaTheme = {
  root: "flex min-w-0 flex-col gap-2 text-sm text-[var(--dcf-harness-fg)]",
  title: "m-0 text-sm font-semibold",
  list: "m-0 flex list-none flex-col p-0",
  profile: "flex min-w-0 flex-col gap-1 border-b border-[var(--dcf-harness-color-border)] py-2 last:border-b-0",
  line: "flex min-w-0 flex-wrap items-center justify-between gap-2",
  who: "flex min-w-0 flex-1 flex-col",
  name: "truncate font-medium",
  muted: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  code: "min-w-0 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-2 py-1 font-mono text-[length:calc(var(--dcf-font-size)*13/14)] break-all select-all",
  field: "flex w-full min-w-0 flex-wrap items-center gap-2",
  grow: "min-w-40 flex-1",
  window: "flex min-w-0 flex-col gap-1",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessProvidersQuotaTheme;
