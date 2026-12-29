/**
 * @module harness-usage/ui/components/summary/theme
 * @description Theme of the usage summary.
 */

/**
 * @description Class slots of the usage summary
 * @interface IHarnessUsageSummaryTheme
 * @property {string} root - the column of cards.
 * @property {string} cardBody - the body of a settings card.
 * @property {string} cardHead - the badge of the number of calls at the top of the calls card.
 * @property {string} chips - the list of widgets.
 * @property {string} tableWrap - the region that scrolls the table sideways.
 * @property {string} table - the table.
 * @property {string} headCell - a cell of its header.
 * @property {string} cell - a cell of a call.
 * @property {string} numeric - added to a cell with a number.
 * @property {string} secondary - added to a column that a narrow screen leaves out.
 * @property {string} moreError - the text after the rows when the next page failed.
 */
export interface IHarnessUsageSummaryTheme {
  readonly root: string;
  readonly cardBody: string;
  readonly cardHead: string;
  readonly chips: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly headCell: string;
  readonly cell: string;
  readonly numeric: string;
  readonly secondary: string;
  readonly moreError: string;
}

/** @const harnessUsageSummaryTheme @type {IHarnessUsageSummaryTheme} */
export const harnessUsageSummaryTheme = {
  root: "flex min-w-0 flex-col gap-6 text-sm text-[var(--dcf-harness-fg)]",
  cardBody: "flex min-w-0 flex-col gap-3 px-6 py-4",
  cardHead: "flex flex-wrap items-center justify-end gap-2",
  chips: "m-0 flex list-none flex-wrap gap-1 p-0",
  tableWrap:
    "overflow-x-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  table: "w-full border-collapse text-xs whitespace-nowrap",
  headCell:
    "border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-left font-semibold text-[var(--dcf-harness-fg-muted)]",
  cell: "border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-left",
  numeric: "text-right! tabular-nums",
  secondary: "max-md:hidden",
  moreError: "text-xs text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessUsageSummaryTheme;
