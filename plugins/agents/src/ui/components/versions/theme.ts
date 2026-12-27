/**
 * @module harness-agents/ui/components/versions/theme
 * @description Theme of the versions window.
 */

/**
 * @description Class slots of the versions window
 * @interface IHarnessAgentsVersionsTheme
 * @property {string} root - the window content.
 * @property {string} body - the list beside the difference, stacked when narrow.
 * @property {string} list - the versions, one over the other.
 * @property {string} row - one version.
 * @property {string} rowActive - the chosen version.
 * @property {string} date - the date of a version.
 * @property {string} badge - the mark of the version in use.
 * @property {string} diff - the difference against the draft.
 * @property {string} empty - no version yet.
 * @property {string} error - the versions could not be read.
 * @property {string} footer - the buttons of the footer.
 */
export interface IHarnessAgentsVersionsTheme {
  readonly root: string;
  readonly body: string;
  readonly list: string;
  readonly row: string;
  readonly rowActive: string;
  readonly date: string;
  readonly badge: string;
  readonly diff: string;
  readonly empty: string;
  readonly error: string;
  readonly footer: string;
}

export const harnessAgentsVersionsTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  body: "flex min-w-0 flex-col gap-4 md:flex-row md:items-start",
  list: "flex min-w-0 flex-col gap-1 md:w-64 md:shrink-0",
  row: "flex w-full items-center justify-between gap-2 rounded-md border border-transparent px-2 py-1.5 text-left hover:bg-[var(--dcf-harness-interactive-hover)]",
  rowActive: "border-[var(--dcf-harness-color-border)]! bg-[var(--dcf-harness-interactive-hover)]!",
  date: "text-xs text-[var(--dcf-harness-fg-muted)]",
  badge: "rounded-full border border-[var(--dcf-harness-color-border)] px-2 py-0.5 text-[11px] text-[var(--dcf-harness-fg-muted)]",
  diff: "min-w-0 flex-1",
  empty: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessAgentsVersionsTheme;
