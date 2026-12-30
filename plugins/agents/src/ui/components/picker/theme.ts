/**
 * @module harness-agents/ui/components/picker/theme
 * @description Theme of the tools and skills window.
 */

/**
 * @description Class slots of the tools and skills window
 * @interface IHarnessAgentsPickerTheme
 * @property {string} root - the list and what is over it.
 * @property {string} filters - the way of the list and the search, two equal columns.
 * @property {string} mode - the select of the way of the tools list.
 * @property {string} hint - what an empty choice means.
 * @property {string} search - the search field.
 * @property {string} allHint - what every tool means.
 * @property {string} stateBox - the box that keeps the height while loading or empty.
 * @property {string} empty - no result for the search.
 * @property {string} footer - the count and the buttons of the footer.
 * @property {string} count - the number of ticked rows.
 * @property {string} actions - the buttons of the footer.
 * @property {string} row - one row: a line below, no side inset.
 * @property {string} rowControl - the tick column, at the right edge.
 * @property {string} rowHelper - the two-line description.
 * @property {string} scroller - the fixed box of the list.
 */
export interface IHarnessAgentsPickerTheme {
  readonly root: string;
  readonly filters: string;
  readonly mode: string;
  readonly hint: string;
  readonly search: string;
  readonly allHint: string;
  readonly stateBox: string;
  readonly empty: string;
  readonly footer: string;
  readonly count: string;
  readonly actions: string;
  readonly row: string;
  readonly rowControl: string;
  readonly rowHelper: string;
  readonly scroller: string;
}

/** Height of the list box: it does not jump while one searches. */
const LIST_HEIGHT = "h-[min(30rem,55vh)]";

export const harnessAgentsPickerTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  filters: "grid min-w-0 grid-cols-2 items-center gap-4",
  mode: "w-full min-w-0",
  hint: "m-0 min-w-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  search: "w-full min-w-0",
  allHint: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  stateBox: `flex ${LIST_HEIGHT} items-center justify-center`,
  empty: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  footer: "flex w-full flex-wrap items-center justify-between gap-2",
  count: "text-xs text-[var(--dcf-harness-fg-muted)]",
  actions: "ml-auto flex items-center gap-2",
  row: "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-[var(--dcf-harness-color-border)] px-0 py-3",
  rowControl: "flex min-w-0 items-center justify-end",
  rowHelper: "m-0 line-clamp-2 break-words text-xs text-[var(--dcf-harness-fg-muted)]",
  scroller: `relative ${LIST_HEIGHT} scroll-py-4 overflow-x-hidden overflow-y-auto`,
} as const satisfies IHarnessAgentsPickerTheme;
