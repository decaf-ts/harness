/**
 * @module harness-agents/ui/components/versions/theme
 * @description Theme of the versions window.
 */

/**
 * @description Class slots of the versions window
 * @interface IHarnessAgentsVersionsTheme
 * @property {string} root - the window content.
 * @property {string} hint - what the difference compares.
 * @property {string} body - the list of 240 beside the difference; each scrolls alone.
 * @property {string} list - the versions, one over the other.
 * @property {string} row - one version, its two lines and the mark of the one in use.
 * @property {string} rowActive - the chosen version.
 * @property {string} rowMain - the number over the date.
 * @property {string} title - the number of the version.
 * @property {string} date - the date of a version, without seconds.
 * @property {string} badge - the mark of the version in use, as text.
 * @property {string} diff - the difference against the draft.
 * @property {string} empty - no version yet.
 * @property {string} error - the versions could not be read.
 * @property {string} footer - the buttons of the footer.
 */
export interface IHarnessAgentsVersionsTheme {
  readonly root: string;
  readonly hint: string;
  readonly body: string;
  readonly list: string;
  readonly row: string;
  readonly rowActive: string;
  readonly rowMain: string;
  readonly title: string;
  readonly date: string;
  readonly badge: string;
  readonly diff: string;
  readonly empty: string;
  readonly error: string;
  readonly footer: string;
}

/** Height of the two columns, shared by the list and the difference. */
const BODY_HEIGHT = "sm:h-[min(30rem,55vh)]";

export const harnessAgentsVersionsTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  hint: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  body: `grid min-w-0 grid-cols-1 gap-4 ${BODY_HEIGHT} sm:grid-cols-[240px_minmax(0,1fr)]`,
  list: `flex min-w-0 flex-col gap-1 overflow-y-auto max-h-40 sm:max-h-none sm:h-full`,
  row: "flex w-full cursor-pointer items-start justify-between gap-2 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-left hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  rowActive: "border-[var(--dcf-harness-color-border)]! bg-[var(--dcf-harness-interactive-hover)]!",
  rowMain: "flex min-w-0 flex-col",
  title: "min-w-0 truncate text-sm font-medium",
  date: "min-w-0 truncate text-xs text-[var(--dcf-harness-fg-muted)]",
  badge: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  diff: `min-w-0 overflow-y-auto sm:h-full`,
  empty: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessAgentsVersionsTheme;
