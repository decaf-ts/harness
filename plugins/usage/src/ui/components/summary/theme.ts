/**
 * @module harness-usage/ui/components/summary/theme
 * @description Theme of the usage summary.
 */

/**
 * @description Class slots of the usage summary
 * @interface IHarnessUsageSummaryTheme
 * @property {string} root - the column.
 * @property {string} header - the text and the number of calls.
 * @property {string} intro - the text.
 * @property {string} status - the line shown while the calls are read.
 * @property {string} totals - the cards of the currencies.
 * @property {string} card - the box of one of them.
 * @property {string} total - one of them.
 * @property {string} currency - its currency.
 * @property {string} value - its amount.
 * @property {string} stats - its calls and tokens.
 * @property {string} stat - one of them.
 * @property {string} term - the name of a number.
 * @property {string} number - the number.
 * @property {string} widgets - the widgets of the plugins.
 * @property {string} widgetsTitle - their title.
 * @property {string} chips - their list.
 * @property {string} tableWrap - the region that scrolls the table sideways.
 * @property {string} table - the table.
 * @property {string} headCell - a cell of its header.
 * @property {string} cell - a cell of a call.
 * @property {string} numeric - added to a cell with a number.
 * @property {string} secondary - added to a column that a narrow screen leaves out.
 */
export interface IHarnessUsageSummaryTheme {
  readonly root: string;
  readonly header: string;
  readonly intro: string;
  readonly status: string;
  readonly totals: string;
  readonly card: string;
  readonly total: string;
  readonly currency: string;
  readonly value: string;
  readonly stats: string;
  readonly stat: string;
  readonly term: string;
  readonly number: string;
  readonly widgets: string;
  readonly widgetsTitle: string;
  readonly chips: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly headCell: string;
  readonly cell: string;
  readonly numeric: string;
  readonly secondary: string;
}

/** @const harnessUsageSummaryTheme @type {IHarnessUsageSummaryTheme} */
export const harnessUsageSummaryTheme = {
  root: "flex min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex flex-wrap items-start justify-between gap-3",
  intro: "max-w-prose text-sm",
  status: "flex items-center gap-2 text-[var(--dcf-harness-fg-muted)]",
  totals: "m-0 grid auto-rows-fr list-none grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3 p-0",
  card: "block h-full",
  total: "flex flex-col gap-2",
  currency: "m-0 text-xs font-semibold text-[var(--dcf-harness-fg-muted)]",
  value: "m-0 text-2xl leading-tight font-bold tabular-nums",
  stats: "m-0 grid grid-cols-3 gap-2",
  stat: "flex min-w-0 flex-col gap-0.5",
  term: "text-xs text-[var(--dcf-harness-fg-muted)]",
  number: "m-0 text-sm tabular-nums",
  widgets: "flex flex-col gap-2",
  widgetsTitle: "m-0! text-sm!",
  chips: "m-0 flex list-none flex-wrap gap-1 p-0",
  tableWrap:
    "overflow-x-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  table: "w-full border-collapse text-xs whitespace-nowrap",
  headCell:
    "border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-left font-semibold text-[var(--dcf-harness-fg-muted)]",
  cell: "border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-left",
  numeric: "text-right! tabular-nums",
  secondary: "max-md:hidden",
} as const satisfies IHarnessUsageSummaryTheme;
