/**
 * @module harness-usage/ui/components/attribution/theme
 * @description Theme of the cost attribution.
 */
import type { IProgressPaletteEntry } from "@decaf-ts/for-angular";

/**
 * @description Class slots of the cost attribution
 * @interface IHarnessUsageAttributionTheme
 * @property {string} root - the column.
 * @property {string} header - the text, the export and the number of calls.
 * @property {string} intro - the text.
 * @property {string} actions - the export and the number of calls.
 * @property {string} tiles - the numbers over the charts.
 * @property {string} tileLabel - the name of a number.
 * @property {string} tileValue - the number.
 * @property {string} tileNote - the line under it.
 * @property {string} trends - the chart in time beside the breakdowns.
 * @property {string} side - the column of the breakdowns.
 * @property {string} cardHead - the first line of a card.
 * @property {string} cardTitle - the title of a card.
 * @property {string} group - buttons side by side.
 * @property {string} muted - a secondary text.
 * @property {string} list - rows one under the other.
 * @property {string} breakdownRow - one project or model.
 * @property {string} breakdownLabel - its name.
 * @property {string} amount - an amount at the end of a row.
 * @property {string} branch - one project or task that opens.
 * @property {string} branchHead - its line.
 * @property {string} branchName - its name.
 * @property {string} branchBody - what it has inside.
 * @property {string} leaf - one agent.
 * @property {string} meter - a name, its bar and its amount.
 * @property {string} meterBar - the bar.
 * @property {string} setting - one guardrail and its state.
 * @property {string} tableWrap - the region that scrolls the table sideways.
 * @property {string} table - the table.
 * @property {string} headCell - a cell of its header.
 * @property {string} cell - a cell of its body.
 * @property {string} numeric - added to a cell with a number.
 * @property {IProgressPaletteEntry[]} budgetPalette - colours of the budget bar: warning at 80%, stop at 100%.
 * @property {IProgressPaletteEntry[]} limitPalette - colours of the limit of a provider: warning at 75%, danger at 95%.
 */
export interface IHarnessUsageAttributionTheme {
  readonly root: string;
  readonly header: string;
  readonly intro: string;
  readonly actions: string;
  readonly tiles: string;
  readonly tileLabel: string;
  readonly tileValue: string;
  readonly tileNote: string;
  readonly trends: string;
  readonly side: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly group: string;
  readonly muted: string;
  readonly list: string;
  readonly breakdownRow: string;
  readonly breakdownLabel: string;
  readonly amount: string;
  readonly branch: string;
  readonly branchHead: string;
  readonly branchName: string;
  readonly branchBody: string;
  readonly leaf: string;
  readonly meter: string;
  readonly meterBar: string;
  readonly setting: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly headCell: string;
  readonly cell: string;
  readonly numeric: string;
  readonly budgetPalette: IProgressPaletteEntry[];
  readonly limitPalette: IProgressPaletteEntry[];
}

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]";
const DANGER = "bg-error-500 dark:bg-error-400";
const WARNING = "bg-warning-500 dark:bg-warning-400";
const NORMAL = "bg-primary-500 dark:bg-primary-400";

/** @const harnessUsageAttributionTheme @type {IHarnessUsageAttributionTheme} */
export const harnessUsageAttributionTheme = {
  root: "flex min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex flex-wrap items-start justify-between gap-3",
  intro: "max-w-prose text-sm",
  actions: "flex flex-wrap items-center gap-2",
  tiles: "grid auto-rows-fr grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3",
  tileLabel: "m-0 text-xs font-medium text-[var(--dcf-harness-fg-muted)]",
  tileValue: "m-0 mt-1 text-xl font-bold tabular-nums",
  tileNote: "m-0 mt-0.5 text-xs text-[var(--dcf-harness-fg-muted)]",
  trends: "grid grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] items-start gap-4 max-lg:grid-cols-1",
  side: "flex min-w-0 flex-col gap-4",
  cardHead: "mb-3 flex flex-wrap items-center justify-between gap-2",
  cardTitle: "m-0! text-sm!",
  group: "flex flex-wrap items-center gap-1",
  muted: "text-xs text-[var(--dcf-harness-fg-muted)]",
  list: "m-0 flex list-none flex-col gap-2 p-0",
  breakdownRow: "grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)_auto] items-center gap-2 text-xs",
  breakdownLabel: "truncate",
  amount: "text-right whitespace-nowrap tabular-nums",
  branch: "rounded-md border border-[var(--dcf-harness-color-border)]",
  branchHead: `flex cursor-pointer flex-wrap items-center gap-2 rounded-md px-3 py-2 text-xs hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:-outline-offset-2 ${FOCUS}`,
  branchName: "min-w-0 flex-1 truncate font-medium",
  branchBody: "m-0 flex list-none flex-col gap-1 px-3 pt-1 pb-3",
  leaf: "flex items-center gap-2 py-1 text-xs",
  meter: "flex flex-wrap items-center gap-3 text-xs",
  meterBar: "min-w-32 flex-1",
  setting: "m-0 flex items-center justify-between gap-2 text-xs",
  tableWrap: `overflow-x-auto focus-visible:outline-offset-2 ${FOCUS}`,
  table: "w-full border-collapse text-xs whitespace-nowrap",
  headCell:
    "border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-left font-semibold text-[var(--dcf-harness-fg-muted)]",
  cell: "border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-left",
  numeric: "text-right! tabular-nums",
  budgetPalette: [
    { rule: ">=100", color: DANGER },
    { rule: ">=80", color: WARNING },
    { rule: ">=0", color: NORMAL },
  ],
  limitPalette: [
    { rule: ">=95", color: DANGER },
    { rule: ">=75", color: WARNING },
    { rule: ">=0", color: NORMAL },
  ],
} satisfies IHarnessUsageAttributionTheme;
