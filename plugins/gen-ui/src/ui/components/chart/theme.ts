/**
 * @module harness-genui/ui/components/chart/theme
 * @description Tailwind class slots of the chart of an `echart` node.
 */

/**
 * @description Tailwind class slots of the chart component.
 * @property {string} root - Root of the block.
 * @property {string} title - Title above a table or a notice; a drawn chart carries its own.
 * @property {string} empty - Notice: no data, a format no longer drawn, or a failed chart.
 * @property {string} tableWrap - Scroll box of the values table.
 * @property {string} table - The values table.
 * @property {string} headerCell - Table header cell.
 * @property {string} cell - Table body cell.
 * @property {string} keys - List of the datum colours the chart cannot paint.
 * @property {string} key - One entry of that list.
 * @property {string} keySwatch - Colour dot of an entry.
 * @interface IDcfHarnessGenUiChartTheme
 */
export interface IDcfHarnessGenUiChartTheme {
  readonly root: string;
  readonly title: string;
  readonly empty: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly headerCell: string;
  readonly cell: string;
  readonly keys: string;
  readonly key: string;
  readonly keySwatch: string;
}

/**
 * @description Theme of the chart component.
 * @const dcfHarnessGenUiChartTheme
 */
export const dcfHarnessGenUiChartTheme = {
  root: "w-full",
  title: "mb-1 text-sm font-semibold text-gray-900 dark:text-white",
  empty: "m-0 text-sm text-gray-600 dark:text-gray-400",
  tableWrap: "overflow-x-auto",
  table: "w-full border-collapse text-sm text-gray-900 dark:text-white",
  headerCell: "border-b border-gray-200 px-2 py-1 text-left font-semibold dark:border-gray-700",
  cell: "border-b border-gray-200 px-2 py-1 dark:border-gray-700",
  keys: "m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-xs text-gray-600 dark:text-gray-400",
  key: "flex items-center gap-1",
  keySwatch: "size-2 rounded-full",
} as const satisfies IDcfHarnessGenUiChartTheme;
