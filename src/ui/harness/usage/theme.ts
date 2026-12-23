/**
 * @module harness-ui/usage/theme
 * @description Tailwind class slots of the harness usage and cost-attribution pages.
 * @summary Holds the class strings rendered by both usage pages. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string, and every colour comes from the library palette.
 */

/**
 * @description Tailwind class slots rendered by the usage page.
 * @summary Colours come from the palette; only the root keeps a stable non-BEM
 * `dcf-harness-usage-page` hook.
 * @property {string} root - Page column and its root hook.
 * @property {string} header - Page header row.
 * @property {string} heading - Title/subtitle column.
 * @property {string} title - Page title.
 * @property {string} subtitle - Page subtitle.
 * @property {string} count - Call count badge.
 * @property {string} status - Loading status line.
 * @property {string} error - Error banner surface.
 * @property {string} totals - Per-currency totals grid.
 * @property {string} total - One total card list item.
 * @property {string} totalArticle - One total card surface.
 * @property {string} totalCurrency - Currency code line.
 * @property {string} totalValue - Total amount line.
 * @property {string} totalStats - Total stats grid.
 * @property {string} totalStat - One total stat column.
 * @property {string} totalTerm - Total stat term.
 * @property {string} totalStatValue - Total stat value.
 * @property {string} widgets - Widgets section column.
 * @property {string} widgetsTitle - Widgets section heading.
 * @property {string} chips - Chip list reset.
 * @property {string} chip - One monospace chip.
 * @property {string} tableWrap - Scrollable table region.
 * @property {string} table - Usage table typography.
 * @property {string} tableHeadCell - Usage table header cell.
 * @property {string} tableCell - Usage table body cell.
 * @property {string} numCell - Right-aligned numeric cell.
 * @property {string} secondaryCell - Secondary column hidden on narrow screens.
 * @property {string} empty - Empty state notice.
 * @interface IHarnessUsageTheme
 * @memberOf module:harness-ui/usage/theme
 */
export interface IHarnessUsageTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly subtitle: string;
  readonly count: string;
  readonly status: string;
  readonly error: string;
  readonly totals: string;
  readonly total: string;
  readonly totalArticle: string;
  readonly totalCurrency: string;
  readonly totalValue: string;
  readonly totalStats: string;
  readonly totalStat: string;
  readonly totalTerm: string;
  readonly totalStatValue: string;
  readonly widgets: string;
  readonly widgetsTitle: string;
  readonly chips: string;
  readonly chip: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly tableHeadCell: string;
  readonly tableCell: string;
  readonly numCell: string;
  readonly secondaryCell: string;
  readonly empty: string;
}

const PAGE_HEADER = 'flex flex-wrap items-start justify-between gap-3';
const PAGE_HEADING = 'flex flex-col gap-1';
const PAGE_TITLE = 'm-0 text-xl leading-tight font-[650]';
const PAGE_SUBTITLE = 'm-0 max-w-[60ch] text-sm text-gray-500 dark:text-gray-400';
const PAGE_COUNT =
  'inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-primary-50 px-2 font-semibold tabular-nums text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-400';
const EMPTY_NOTICE =
  'm-0 rounded-[0.875rem] border border-dashed border-gray-200 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300';
const CHIPS_LIST = 'm-0 flex list-none flex-wrap gap-1 p-0';
const CHIP_ITEM =
  'rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 font-mono text-xs dark:border-gray-700 dark:bg-white/[0.04]';

/** @description Tailwind classes consumed by the usage page. @const harnessUsageTheme @type {IHarnessUsageTheme} */
export const harnessUsageTheme = {
  root: 'dcf-harness-usage-page flex flex-col gap-4 p-4 text-gray-900 dark:text-white',
  header: PAGE_HEADER,
  heading: PAGE_HEADING,
  title: PAGE_TITLE,
  subtitle: PAGE_SUBTITLE,
  count: PAGE_COUNT,
  status: 'm-0 text-gray-600 dark:text-gray-300',
  error:
    'm-0 rounded-[0.625rem] border border-error-500 bg-error-50 p-3 text-gray-900 dark:border-error-400 dark:bg-error-500/10 dark:text-white',
  totals: 'm-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3 p-0',
  total: 'list-none',
  totalArticle:
    'flex h-full flex-col gap-2 rounded-[0.875rem] border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-white/[0.03]',
  totalCurrency: 'm-0 text-xs font-semibold tracking-[0.04em] text-gray-500 dark:text-gray-400',
  totalValue: 'm-0 text-2xl leading-tight font-bold tabular-nums',
  totalStats: 'm-0 grid grid-cols-3 gap-2',
  totalStat: 'flex min-w-0 flex-col gap-0.5',
  totalTerm: 'text-[length:calc(var(--dcf-font-size)*11/14)] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  totalStatValue: 'm-0 text-sm tabular-nums',
  widgets: 'flex flex-col gap-2',
  widgetsTitle:
    'm-0 text-xs font-semibold tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  chips: CHIPS_LIST,
  chip: CHIP_ITEM,
  tableWrap:
    'overflow-x-auto rounded-[0.875rem] border border-gray-200 bg-white focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-white/[0.03] dark:focus-visible:outline-primary-400',
  table: 'w-full border-collapse text-[length:calc(var(--dcf-font-size)*13/14)] whitespace-nowrap',
  tableHeadCell:
    'sticky top-0 border-b border-gray-200 bg-gray-50 px-3 py-2 text-left text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold tracking-[0.04em] text-gray-600 uppercase dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300',
  tableCell:
    'border-b border-gray-200 px-3 py-2 text-left last:border-b-0 dark:border-gray-700',
  numCell: 'text-right tabular-nums',
  secondaryCell: 'max-[760px]:hidden',
  empty: EMPTY_NOTICE,
} as const satisfies IHarnessUsageTheme;

/**
 * @description Tailwind class slots rendered by the cost-attribution page.
 * @summary Colours come from the palette; only the root keeps a stable non-BEM
 * `dcf-harness-cost-page` hook. Legend colour classes are bound to the chart palette.
 * @property {string} root - Page column and its root hook.
 * @property {string} head - Header row.
 * @property {string} title - Page title.
 * @property {string} subtitle - Page subtitle.
 * @property {string} spacer - Flexible spacer.
 * @property {string} exportGroup - Export group row.
 * @property {string} exportLabel - Export group label.
 * @property {string} exportButton - Export button surface.
 * @property {string} calls - Call count pill.
 * @property {string} chrome - View toolbar.
 * @property {string} tab - View tab.
 * @property {string} tabActive - Active view tab.
 * @property {string} seg - Breakdown seg control.
 * @property {string} segButton - Breakdown seg button.
 * @property {string} segButtonActive - Active breakdown seg button.
 * @property {string} range - Toolbar range label.
 * @property {string} error - Error banner.
 * @property {string} tiles - KPI tiles grid.
 * @property {string} tile - One KPI tile surface.
 * @property {string} tileLabel - Tile label.
 * @property {string} tileValue - Tile value.
 * @property {string} tileSub - Tile sub line.
 * @property {string} grid - Trend grid.
 * @property {string} side - Trend side column.
 * @property {string} card - One section card surface.
 * @property {string} cardHead - Card header row.
 * @property {string} cardTitle - Card title.
 * @property {string} cardBody - Card body padding.
 * @property {string} pill - Budget pill.
 * @property {string} pillWarn - Budget pill warning tone.
 * @property {string} pillFail - Budget pill fail tone.
 * @property {string} muted - Muted meta text.
 * @property {string} chartSvg - Spend chart SVG.
 * @property {string} chartArea - Spend chart area path.
 * @property {string} chartLine - Spend chart line.
 * @property {string} chartBudgetLine - Spend chart budget line.
 * @property {string} chartAxis - Spend chart axis labels row.
 * @property {string} legend - Chart legend list.
 * @property {string} legendItem - One legend item.
 * @property {string} legendDot - Legend colour dot.
 * @property {string} dotSpend - Spend legend dot colour.
 * @property {string} dotBudget - Budget legend dot colour.
 * @property {string} breakdown - Breakdown list column.
 * @property {string} breakdownRow - One breakdown row.
 * @property {string} breakdownLabel - Breakdown row label.
 * @property {string} breakdownBar - Breakdown progress bar.
 * @property {string} breakdownValue - Breakdown row value.
 * @property {string} stacked - Stacked day chart row.
 * @property {string} stackedCol - One stacked day column.
 * @property {string} stackedBars - Stacked day SVG.
 * @property {string} stackedLabel - Stacked day label.
 * @property {string} drill - Drill-down list column.
 * @property {string} drillProject - One drill-down project disclosure.
 * @property {string} drillTask - One drill-down task disclosure.
 * @property {string} drillSummary - Drill-down summary row.
 * @property {string} drillSummarySub - Task summary sub row.
 * @property {string} drillName - Project name.
 * @property {string} drillTaskId - Task id mono.
 * @property {string} drillCost - Drill-down cost value.
 * @property {string} drillBody - Drill-down body padding.
 * @property {string} drillAgents - Drill-down agents list.
 * @property {string} drillAgent - One drill-down agent row.
 * @property {string} guardrails - Guardrails column.
 * @property {string} guardrailsRun - Per-run cap row.
 * @property {string} guardrailsList - Guardrails list.
 * @property {string} guardrailRow - One guardrail row.
 * @property {string} budget - Budget row.
 * @property {string} budgetProgress - Budget progress bar.
 * @property {string} budgetLabel - Budget value label.
 * @property {string} toggle - Guardrail state pill.
 * @property {string} toggleOn - Guardrail on state pill.
 * @property {string} table - Attribution table typography.
 * @property {string} tableHeadCell - Attribution table header cell.
 * @property {string} tableCell - Attribution table body cell.
 * @property {string} numCell - Right-aligned numeric cell.
 * @property {string} emptyCell - Empty attribution row cell.
 * @property {string} limits - Provider limits column.
 * @property {string} limit - One provider limit row.
 * @property {string} limitLabel - Provider limit label.
 * @property {string} limitBar - Provider limit progress bar.
 * @interface IHarnessCostAttributionTheme
 * @memberOf module:harness-ui/usage/theme
 */
export interface IHarnessCostAttributionTheme {
  readonly root: string;
  readonly head: string;
  readonly title: string;
  readonly subtitle: string;
  readonly spacer: string;
  readonly exportGroup: string;
  readonly exportLabel: string;
  readonly exportButton: string;
  readonly calls: string;
  readonly chrome: string;
  readonly tab: string;
  readonly tabActive: string;
  readonly seg: string;
  readonly segButton: string;
  readonly segButtonActive: string;
  readonly range: string;
  readonly error: string;
  readonly tiles: string;
  readonly tile: string;
  readonly tileLabel: string;
  readonly tileValue: string;
  readonly tileSub: string;
  readonly grid: string;
  readonly side: string;
  readonly card: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly cardBody: string;
  readonly pill: string;
  readonly pillWarn: string;
  readonly pillFail: string;
  readonly muted: string;
  readonly chartSvg: string;
  readonly chartArea: string;
  readonly chartLine: string;
  readonly chartBudgetLine: string;
  readonly chartAxis: string;
  readonly legend: string;
  readonly legendItem: string;
  readonly legendDot: string;
  readonly dotSpend: string;
  readonly dotBudget: string;
  readonly breakdown: string;
  readonly breakdownRow: string;
  readonly breakdownLabel: string;
  readonly breakdownBar: string;
  readonly breakdownValue: string;
  readonly stacked: string;
  readonly stackedCol: string;
  readonly stackedBars: string;
  readonly stackedLabel: string;
  readonly drill: string;
  readonly drillProject: string;
  readonly drillTask: string;
  readonly drillSummary: string;
  readonly drillSummarySub: string;
  readonly drillName: string;
  readonly drillTaskId: string;
  readonly drillCost: string;
  readonly drillBody: string;
  readonly drillAgents: string;
  readonly drillAgent: string;
  readonly guardrails: string;
  readonly guardrailsRun: string;
  readonly guardrailsList: string;
  readonly guardrailRow: string;
  readonly budget: string;
  readonly budgetProgress: string;
  readonly budgetLabel: string;
  readonly toggle: string;
  readonly toggleOn: string;
  readonly table: string;
  readonly tableHeadCell: string;
  readonly tableCell: string;
  readonly numCell: string;
  readonly emptyCell: string;
  readonly limits: string;
  readonly limit: string;
  readonly limitLabel: string;
  readonly limitBar: string;
}

const CARD_SURFACE =
  'rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]';
const COST_TABLE_CELL = 'border-b border-gray-200 px-3 py-[9px] text-left dark:border-gray-700';

/** @description Tailwind classes consumed by the cost-attribution page. @const harnessCostAttributionTheme @type {IHarnessCostAttributionTheme} */
export const harnessCostAttributionTheme = {
  root: 'dcf-harness-cost-page mx-auto flex max-w-[1120px] flex-col gap-3.5 px-[18px] pt-5 pb-7 text-gray-900 dark:text-white',
  head: 'flex flex-wrap items-start gap-3',
  title: 'm-0 text-xl font-bold',
  subtitle: 'mt-[3px] mb-0 max-w-[64ch] text-[length:calc(var(--dcf-font-size)*12.5/14)] text-gray-500 dark:text-gray-400',
  spacer: 'flex-1',
  exportGroup: 'flex items-center gap-1.5 self-center',
  exportLabel: 'text-[length:calc(var(--dcf-font-size)*10/14)] tracking-[0.06em] text-gray-500 uppercase dark:text-gray-400',
  exportButton:
    'cursor-pointer rounded-lg border border-gray-200 bg-white px-2.5 py-1 font-[inherit] text-xs text-inherit hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-55 dark:border-gray-700 dark:bg-white/[0.03] dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  calls: 'self-center rounded-full bg-gray-100 px-2.5 py-[3px] text-xs dark:bg-white/[0.06]',
  chrome:
    'flex items-center gap-1 overflow-x-auto rounded-xl border border-gray-200 bg-white p-1 dark:border-gray-700 dark:bg-white/[0.03]',
  tab: 'rounded-lg px-3 py-[5px] text-xs font-semibold whitespace-nowrap text-gray-600 dark:text-gray-300',
  tabActive: 'bg-gray-100 text-gray-900 dark:bg-white/[0.08] dark:text-white',
  seg: 'inline-flex items-center gap-0.5 rounded-lg border border-gray-200 bg-white p-[3px] dark:border-gray-700 dark:bg-white/[0.03]',
  segButton:
    'cursor-pointer rounded-md border-0 bg-transparent px-2.5 py-1 text-[length:calc(var(--dcf-font-size)*11.5/14)] font-semibold whitespace-nowrap text-gray-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-primary-500 dark:text-gray-300 dark:focus-visible:outline-primary-400',
  segButtonActive: 'bg-gray-100 text-gray-900 dark:bg-white/[0.08] dark:text-white',
  range: 'px-3 py-[5px] text-[length:calc(var(--dcf-font-size)*11.5/14)] whitespace-nowrap text-gray-600 dark:text-gray-300',
  error:
    'm-0 rounded-lg border border-error-500 bg-error-50 px-3 py-2.5 text-xs text-error-700 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-400',
  tiles: 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3',
  tile: CARD_SURFACE,
  tileLabel:
    'm-0 text-[length:calc(var(--dcf-font-size)*10/14)] font-bold tracking-[0.06em] text-gray-500 uppercase dark:text-gray-400',
  tileValue: 'mt-1 mb-0 text-xl font-[750] tabular-nums',
  tileSub: 'mt-0.5 mb-0 text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400',
  grid: 'grid grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] items-stretch gap-3.5 max-[720px]:grid-cols-1',
  side: 'flex min-w-0 flex-col gap-3.5',
  card: CARD_SURFACE,
  cardHead: 'flex items-center gap-2 border-b border-gray-200 px-3.5 py-[11px] dark:border-gray-700',
  cardTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*12.5/14)] font-bold',
  cardBody: 'p-3.5',
  pill: 'ms-auto rounded-md bg-gray-100 px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*10.5/14)] font-[650] dark:bg-white/[0.06]',
  pillWarn: 'text-warning-700 dark:text-warning-400',
  pillFail: 'text-error-600 dark:text-error-400',
  muted: 'text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  chartSvg: 'block h-[200px] w-full',
  chartArea: 'fill-primary-500/20 dark:fill-primary-400/25',
  chartLine: 'fill-none stroke-primary-500 dark:stroke-primary-400',
  chartBudgetLine: 'stroke-warning-500 dark:stroke-warning-400',
  chartAxis: 'mt-1 flex justify-between text-[length:calc(var(--dcf-font-size)*10/14)] text-gray-500 dark:text-gray-400',
  legend: 'm-0 mt-2.5 flex list-none flex-wrap gap-3.5 p-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  legendItem: 'inline-flex items-center gap-1.5',
  legendDot: 'h-[9px] w-[9px] rounded-full',
  dotSpend: 'bg-primary-500 dark:bg-primary-400',
  dotBudget: 'bg-warning-500 dark:bg-warning-400',
  breakdown: 'flex flex-col gap-2',
  breakdownRow: 'grid grid-cols-[minmax(0,92px)_minmax(0,1fr)_auto] items-center gap-2.5 text-[length:calc(var(--dcf-font-size)*11.5/14)]',
  breakdownLabel: 'overflow-hidden text-ellipsis whitespace-nowrap text-gray-600 dark:text-gray-300',
  breakdownBar: 'min-w-0',
  breakdownValue: 'text-[length:calc(var(--dcf-font-size)*11/14)] whitespace-nowrap tabular-nums',
  stacked: 'flex items-end gap-2 pt-1.5',
  stackedCol: 'flex h-[180px] min-w-0 flex-1 flex-col items-stretch gap-1',
  stackedBars: 'block min-h-0 flex-1',
  stackedLabel: 'overflow-hidden text-center text-[length:calc(var(--dcf-font-size)*9.5/14)] whitespace-nowrap text-ellipsis text-gray-500 dark:text-gray-400',
  drill: 'flex flex-col gap-1',
  drillProject:
    'overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]',
  drillTask:
    'mx-2.5 my-1 overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]',
  drillSummary:
    'flex cursor-pointer items-center gap-2.5 px-[11px] py-2 text-xs focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  drillSummarySub: 'text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-600 dark:text-gray-300',
  drillName: 'font-[650]',
  drillTaskId: 'font-mono text-[length:calc(var(--dcf-font-size)*11/14)]',
  drillCost: 'min-w-16 text-right text-[length:calc(var(--dcf-font-size)*11.5/14)] tabular-nums',
  drillBody: 'px-2 pt-0.5 pb-2',
  drillAgents: 'my-0 ml-2.5 list-none border-l-2 border-gray-200 px-2 py-1 dark:border-gray-700',
  drillAgent: 'flex items-center gap-2.5 py-1 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-600 dark:text-gray-300',
  guardrails: 'flex flex-col gap-3',
  guardrailsRun: 'm-0 flex items-center justify-between text-xs',
  guardrailsList:
    'm-0 flex list-none flex-col gap-2 border-t border-gray-200 p-0 pt-2.5 dark:border-gray-700',
  guardrailRow: 'flex items-center justify-between gap-2.5 text-xs',
  budget: 'flex items-center gap-3',
  budgetProgress: 'min-w-0 flex-1',
  budgetLabel: 'font-mono text-[length:calc(var(--dcf-font-size)*11.5/14)] whitespace-nowrap',
  toggle:
    'rounded-full bg-gray-100 px-2.5 py-px text-[length:calc(var(--dcf-font-size)*10.5/14)] font-[650] text-gray-600 dark:bg-white/[0.06] dark:text-gray-300',
  toggleOn: 'bg-primary-50 text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-400',
  table: 'w-full border-collapse text-xs',
  tableHeadCell:
    'border-b border-gray-200 px-3 py-[9px] text-left text-[length:calc(var(--dcf-font-size)*10/14)] tracking-[0.06em] text-gray-600 uppercase dark:border-gray-700 dark:text-gray-300',
  tableCell: COST_TABLE_CELL,
  numCell: 'text-right text-[length:calc(var(--dcf-font-size)*11.5/14)] tabular-nums',
  emptyCell:
    'border-b border-gray-200 p-4 text-center text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400',
  limits: 'flex flex-col gap-2.5',
  limit: 'flex items-center gap-2.5 text-xs',
  limitLabel: 'w-[150px] flex-none',
  limitBar: 'min-w-0 flex-1',
} as const satisfies IHarnessCostAttributionTheme;
