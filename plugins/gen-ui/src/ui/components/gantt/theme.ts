/**
 * @module harness-genui/ui/components/gantt/theme
 * @description Tailwind class slots around the library Gantt of a `gantt` node.
 */

/**
 * @description Tailwind class slots of the Gantt component.
 * @property {string} root - Root of the block.
 * @property {string} title - Title above the chart.
 * @property {string} note - Text under the chart: a hint, or a chart that failed to load.
 * @interface IDcfHarnessGenUiGanttTheme
 */
export interface IDcfHarnessGenUiGanttTheme {
  readonly root: string;
  readonly title: string;
  readonly note: string;
}

/**
 * @description Theme of the Gantt component.
 * @const dcfHarnessGenUiGanttTheme
 */
export const dcfHarnessGenUiGanttTheme = {
  root: "w-full min-w-0",
  title: "mb-1 text-sm font-semibold text-gray-900 dark:text-white",
  note: "m-0 mt-1 text-sm text-gray-600 dark:text-gray-400",
} as const satisfies IDcfHarnessGenUiGanttTheme;
