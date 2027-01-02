/**
 * @module harness-prompt-studio/ui/components/dashboard/theme
 * @description Theme of the project dashboard of Prompt Studio.
 */

/**
 * @description Class slots of the project dashboard
 * @interface IHarnessPromptStudioDashboardTheme
 * @property {string} root - the page column.
 * @property {string} header - the title row.
 * @property {string} title - the dashboard title.
 * @property {string} actions - the action buttons row.
 * @property {string} tiles - the totals tiles row.
 * @property {string} tile - one totals tile.
 * @property {string} tileLabel - the caption of a tile.
 * @property {string} tileValue - the value of a tile.
 * @property {string} spendAmount - one currency amount of the total spend tile.
 * @property {string} tileNote - the note under a tile value.
 * @property {string} section - one chart section.
 * @property {string} heading - the heading of a section.
 * @property {string} chart - a chart wrapper.
 * @property {string} legend - the legend list of a chart.
 * @property {string} legendRow - one legend row.
 * @property {string} legendName - the name in a legend row.
 * @property {string} legendCount - the count in a legend row.
 * @property {string} note - an informational line.
 * @property {string} empty - the empty project box.
 * @property {string} emptyText - the empty project explanation.
 * @property {string} alert - a refusal line.
 * @property {string} result - the import result block.
 * @property {string} resultLine - one import count line.
 */
export interface IHarnessPromptStudioDashboardTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly actions: string;
  readonly tiles: string;
  readonly tile: string;
  readonly tileLabel: string;
  readonly tileValue: string;
  readonly spendAmount: string;
  readonly tileNote: string;
  readonly section: string;
  readonly heading: string;
  readonly chart: string;
  readonly legend: string;
  readonly legendRow: string;
  readonly legendName: string;
  readonly legendCount: string;
  readonly note: string;
  readonly empty: string;
  readonly emptyText: string;
  readonly alert: string;
  readonly result: string;
  readonly resultLine: string;
}

export const harnessPromptStudioDashboardTheme = {
  root: "flex w-full min-w-0 flex-col gap-5 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex w-full min-w-0 flex-wrap items-center justify-between gap-2",
  title: "m-0 text-base font-medium text-[var(--dcf-harness-fg)]",
  actions: "flex flex-wrap items-center gap-2",
  tiles: "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5",
  tile:
    "flex min-w-0 flex-col gap-1 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-3",
  tileLabel: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  tileValue: "m-0 min-w-0 break-words text-lg font-medium text-[var(--dcf-harness-fg)]",
  spendAmount: "whitespace-nowrap",
  tileNote: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  section: "flex w-full min-w-0 flex-col gap-2",
  heading: "m-0 text-sm font-medium text-[var(--dcf-harness-fg)]",
  chart: "w-full min-w-0",
  legend: "flex flex-wrap items-center gap-x-4 gap-y-1",
  legendRow: "inline-flex min-w-0 items-center gap-1 text-xs text-[var(--dcf-harness-fg)]",
  legendName: "min-w-0 truncate",
  legendCount: "font-medium text-[var(--dcf-harness-fg-muted)]",
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  empty:
    "flex w-full min-w-0 flex-col items-start gap-3 rounded-lg border border-dashed border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-4",
  emptyText: "m-0 max-w-prose text-sm text-[var(--dcf-harness-fg-muted)]",
  alert:
    "m-0 rounded-md border border-error-500/40 bg-error-500/10 px-2 py-1 text-xs text-error-600 dark:text-error-400",
  result:
    "flex w-full min-w-0 flex-col gap-1 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-3",
  resultLine: "m-0 text-xs text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessPromptStudioDashboardTheme;
