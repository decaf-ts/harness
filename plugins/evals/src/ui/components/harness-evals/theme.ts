/**
 * @module harness-ui/evals/theme
 * @description Tailwind class slots of the harness eval pages.
 * @summary Holds the class strings rendered by {@link HarnessEvalsPage},
 * {@link HarnessEvalResultsPage}, {@link HarnessEvalRunPage} and
 * {@link HarnessPromptEvalPage}. Every slot is a plain Tailwind class string; a class that
 * changes between palettes carries its `dark:` counterpart in the same string, and every
 * colour comes from the library palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `warning-*`, `error-*`). Tone maps are complete class strings keyed by the rendered
 * state so the templates bind one slot per element state.
 */

const EVAL_BUTTON =
  "inline-flex min-h-7 cursor-pointer items-center justify-center rounded-[7px] border border-gray-200 bg-white px-[11px] font-[inherit] text-xs text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] dark:focus-visible:outline-primary-400";

const EVAL_BUTTON_PRIMARY =
  "inline-flex min-h-7 cursor-pointer items-center justify-center rounded-[7px] border border-transparent bg-primary-500 px-[11px] font-[inherit] text-xs font-[650] text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-transparent dark:bg-primary-500 dark:text-gray-950 dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400";

const EVAL_INPUT =
  "min-h-[34px] w-full rounded-lg border border-gray-300 bg-white px-2.5 font-[inherit] text-xs text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300 dark:focus:ring-primary-300/20";

const EVAL_CARD =
  "rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]";

const EVAL_PILL =
  "inline-flex h-[18px] items-center rounded-md bg-gray-100 px-2 text-[length:calc(var(--dcf-font-size)*10.5/14)] font-[650] dark:bg-white/[0.08]";

const EVAL_PILL_NEUTRAL = `${EVAL_PILL} text-gray-600 dark:text-gray-300`;

const EVAL_TABLE_HEAD =
  "border-b border-gray-200 px-3 py-[9px] text-left text-[length:calc(var(--dcf-font-size)*10/14)] font-semibold tracking-[0.06em] uppercase text-gray-500 dark:border-gray-700 dark:text-gray-400";

const EVAL_TABLE_CELL =
  "border-b border-gray-200 px-3 py-[9px] text-left align-top dark:border-gray-700";

const EVAL_TILE_LABEL =
  "m-0 text-[length:calc(var(--dcf-font-size)*10/14)] font-bold tracking-[0.06em] uppercase text-gray-500 dark:text-gray-400";

const EVAL_TILE_SUB =
  "mt-0.5 mb-0 text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400";

const EVAL_CRUMB = "text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400";

const EVAL_TOP_TITLE = "m-0 text-[length:calc(var(--dcf-font-size)*17/14)] font-bold";

const EVAL_EMPTY = "p-4 text-center text-xs text-gray-500 dark:text-gray-400";

const EVAL_EMPTY_FAIL = "p-4 text-center text-xs text-error-700 dark:text-error-400";

const EVAL_TOP =
  "flex flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-[18px] py-3 dark:border-gray-700 dark:bg-gray-900";

const EVAL_TONES = {
  pass: "text-success-700 dark:text-success-400",
  fail: "text-error-700 dark:text-error-400",
  warn: "text-warning-700 dark:text-warning-400",
} as const;

/**
 * @description Tailwind class slots rendered by the evals management page.
 * @summary Colours come from the palette; only the root keeps a stable non-BEM
 * `dcf-harness-evals-page` hook. Tone slots are complete class strings selected by the
 * gate value.
 * @property {string} root - Root page split and its root hook.
 * @property {string} list - Suite rail column.
 * @property {string} listHead - Suite rail head column.
 * @property {string} listTitle - Suite rail title.
 * @property {string} search - Search library field surface.
 * @property {string} listScroll - Scrollable suite list region.
 * @property {string} item - One suite list button surface.
 * @property {string} itemActive - Selected suite list button surface.
 * @property {string} itemRow - Suite item headline row.
 * @property {string} itemGlyph - Suite item glyph tone.
 * @property {string} itemName - Suite item title.
 * @property {string} itemRate - Suite item pass-rate base.
 * @property {string} itemMeta - Suite item metadata line.
 * @property {string} empty - Neutral empty/status line.
 * @property {string} emptyFail - Error alert line.
 * @property {string} main - Main detail column.
 * @property {string} top - Detail header row.
 * @property {string} crumb - Breadcrumb text.
 * @property {string} topTitle - Detail page title.
 * @property {string} pill - Gate pill base without text colour.
 * @property {string} topSpacer - Toolbar spacer.
 * @property {string} button - Neutral library button surface.
 * @property {string} buttonPrimary - Primary library button surface.
 * @property {string} body - Detail body column.
 * @property {string} tabs - Tab strip.
 * @property {string} tab - Inactive tab button.
 * @property {string} tabActive - Selected tab button.
 * @property {string} tiles - KPI tiles grid.
 * @property {string} tile - One KPI tile surface.
 * @property {string} tileK - Tile label.
 * @property {string} tileV - Tile value.
 * @property {string} tileS - Tile sub line.
 * @property {string} card - One section card surface.
 * @property {string} cardHead - Card header row.
 * @property {string} cardTitle - Card title.
 * @property {string} cardPanel - Card body padding for panel tabs.
 * @property {string} table - Data table typography.
 * @property {string} tableCell - Table body cell.
 * @property {string} tableHeadCell - Table header cell.
 * @property {string} rowHeader - Definition row header cell.
 * @property {string} gridHead - Grid table header cell.
 * @property {string} runRow - Clickable run row.
 * @property {string} num - Right-aligned numeric cell.
 * @property {string} dim - Muted metadata cell.
 * @property {string} tag - Small neutral tag.
 * @property {string} muted - Muted secondary text.
 * @property {string} emptyFull - Centered full-height empty notice.
 * @property {Readonly<Record<string, string>>} gateTone - Pass/fail/warn text tone per gate.
 * @interface IHarnessEvalsTheme
 * @memberOf module:harness-ui/evals/theme
 */
export interface IHarnessEvalsTheme {
  readonly root: string;
  readonly list: string;
  readonly listHead: string;
  readonly listTitle: string;
  readonly search: string;
  readonly listScroll: string;
  readonly item: string;
  readonly itemActive: string;
  readonly itemRow: string;
  readonly itemGlyph: string;
  readonly itemName: string;
  readonly itemRate: string;
  readonly itemMeta: string;
  readonly empty: string;
  readonly emptyFail: string;
  readonly main: string;
  readonly top: string;
  readonly crumb: string;
  readonly topTitle: string;
  readonly pill: string;
  readonly topSpacer: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly body: string;
  readonly tabs: string;
  readonly tab: string;
  readonly tabActive: string;
  readonly tiles: string;
  readonly tile: string;
  readonly tileK: string;
  readonly tileV: string;
  readonly tileS: string;
  readonly card: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly cardPanel: string;
  readonly table: string;
  readonly tableCell: string;
  readonly tableHeadCell: string;
  readonly rowHeader: string;
  readonly gridHead: string;
  readonly runRow: string;
  readonly num: string;
  readonly dim: string;
  readonly tag: string;
  readonly muted: string;
  readonly emptyFull: string;
  readonly gateTone: Readonly<Record<string, string>>;
}

const EVAL_ITEM_BASE =
  "flex w-[calc(100%-16px)] cursor-pointer flex-col gap-[3px] mx-2 my-0.5 rounded-[9px] border border-transparent bg-transparent px-[11px] py-[9px] text-left font-[inherit] text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400";

/** @description Tailwind classes consumed by the evals management page. @const harnessEvalsTheme @type {IHarnessEvalsTheme} */
export const harnessEvalsTheme = {
  root: "dcf-harness-evals-page flex h-full min-h-0 bg-gray-50 text-gray-900 max-[820px]:flex-col dark:bg-gray-950 dark:text-white",
  list: "flex min-h-0 w-[300px] flex-none flex-col border-r border-gray-200 bg-white max-[820px]:max-h-[40%] max-[820px]:w-auto max-[820px]:border-r-0 max-[820px]:border-b dark:border-gray-700 dark:bg-gray-900",
  listHead: "flex flex-col gap-2.5 p-3.5",
  listTitle: "m-0 text-[length:calc(var(--dcf-font-size)*15/14)] font-[650]",
  search: EVAL_INPUT,
  listScroll: "flex-1 overflow-auto pb-3",
  item: EVAL_ITEM_BASE,
  itemActive:
    "flex w-[calc(100%-16px)] cursor-pointer flex-col gap-[3px] mx-2 my-0.5 rounded-[9px] border border-primary-500 bg-primary-50 px-[11px] py-[9px] text-left font-[inherit] text-gray-900 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-primary-400 dark:bg-primary-500/[0.12] dark:text-white dark:hover:bg-primary-500/[0.12] dark:focus-visible:outline-primary-400",
  itemRow: "flex items-center gap-2",
  itemGlyph: "text-primary-500 dark:text-primary-400",
  itemName: "flex-1 text-[length:calc(var(--dcf-font-size)*12.5/14)] font-[650]",
  itemRate: "text-[length:calc(var(--dcf-font-size)*11/14)] font-bold",
  itemMeta: "flex flex-wrap gap-1.5 text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-600 dark:text-gray-300",
  empty: EVAL_EMPTY,
  emptyFail: EVAL_EMPTY_FAIL,
  main: "flex min-h-0 min-w-0 flex-1 flex-col",
  top: EVAL_TOP,
  crumb: EVAL_CRUMB,
  topTitle: EVAL_TOP_TITLE,
  pill: EVAL_PILL,
  topSpacer: "flex-1",
  button: EVAL_BUTTON,
  buttonPrimary: EVAL_BUTTON_PRIMARY,
  body: "flex flex-1 flex-col gap-3.5 overflow-auto px-[18px] pt-4 pb-6",
  tabs: "flex flex-wrap gap-0.5 border-b border-gray-200 px-0.5 dark:border-gray-700",
  tab: "cursor-pointer border-0 border-b-2 border-transparent bg-transparent px-[11px] py-2 font-[inherit] text-xs text-gray-500 dark:text-gray-400",
  tabActive:
    "cursor-pointer border-0 border-b-2 border-primary-500 bg-transparent px-[11px] py-2 font-[inherit] text-xs font-[650] text-gray-900 dark:border-primary-400 dark:text-white",
  tiles: "grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-3",
  tile: `${EVAL_CARD} px-[15px] py-[13px] shadow-sm`,
  tileK: EVAL_TILE_LABEL,
  tileV: "mt-1 mb-0 text-[length:calc(var(--dcf-font-size)*22/14)] font-[750]",
  tileS: EVAL_TILE_SUB,
  card: `${EVAL_CARD} shadow-sm`,
  cardHead:
    "flex items-center gap-2 border-b border-gray-200 px-3.5 py-[11px] dark:border-gray-700",
  cardTitle: "m-0 text-[length:calc(var(--dcf-font-size)*12.5/14)] font-bold",
  cardPanel: `${EVAL_CARD} shadow-sm p-4`,
  table: "w-full border-collapse text-xs",
  tableCell: EVAL_TABLE_CELL,
  tableHeadCell: EVAL_TABLE_HEAD,
  rowHeader:
    "w-[200px] border-b border-gray-200 px-3 py-[9px] text-left align-top font-[650] text-gray-500 dark:border-gray-700 dark:text-gray-400",
  gridHead: EVAL_TABLE_HEAD,
  runRow: "cursor-pointer hover:bg-gray-50 dark:hover:bg-white/[0.06]",
  num: "text-right tabular-nums",
  dim: "text-gray-500 dark:text-gray-400",
  tag: "rounded-[5px] bg-gray-100 px-[7px] text-[length:calc(var(--dcf-font-size)*10/14)] font-semibold dark:bg-white/[0.08]",
  muted: "text-gray-500 dark:text-gray-400",
  emptyFull: "m-auto p-4 text-center text-xs text-gray-500 dark:text-gray-400",
  gateTone: EVAL_TONES,
} as const satisfies IHarnessEvalsTheme;

const RESULT_TILE_VALUE = "mt-1 mb-0 text-[length:calc(var(--dcf-font-size)*22/14)] font-[750]";

/**
 * @description Tailwind class slots rendered by the eval-results decision page.
 * @summary Colours come from the palette; only the root keeps a stable non-BEM
 * `dcf-harness-eval-results-page` hook. Distribution tones are complete fill
 * strings selected per bucket.
 * @property {string} root - Root page column and root hook.
 * @property {string} top - Sticky results header row.
 * @property {string} crumb - Breadcrumb text.
 * @property {string} topTitle - Run title.
 * @property {string} pill - Status/gate pill base without text colour.
 * @property {string} topSpacer - Toolbar spacer.
 * @property {string} button - Neutral library button surface.
 * @property {string} buttonPrimary - Primary library button surface.
 * @property {string} body - Results body column.
 * @property {string} tiles - KPI tiles grid.
 * @property {string} tile - One KPI tile surface.
 * @property {string} tileK - Tile label.
 * @property {string} tileV - Tile value.
 * @property {string} tileS - Tile sub line.
 * @property {string} card - One section card surface.
 * @property {string} cardHead - Card header row.
 * @property {string} cardTitle - Card title.
 * @property {string} cardBody - Card body padding.
 * @property {string} table - Data table typography.
 * @property {string} tableCell - Table cell.
 * @property {string} tableHeadCell - Table header cell.
 * @property {string} bestRow - Best comparison row surface.
 * @property {string} runRow - Clickable row hover surface.
 * @property {string} strong - Strong emphasis text.
 * @property {string} num - Right-aligned numeric cell.
 * @property {string} mono - Monospace text.
 * @property {string} grid - Trend and distribution grid.
 * @property {string} chart - Trend chart surface.
 * @property {string} chartCol - One trend column.
 * @property {string} chartBar - Trend bar fill.
 * @property {string} chartBarPass - Passing trend bar fill.
 * @property {string} chartLabel - Trend value label.
 * @property {string} stack - Vertical distribution stack.
 * @property {string} dist - One distribution row.
 * @property {string} distLabel - Distribution bucket label.
 * @property {string} distBar - Distribution bar track.
 * @property {string} distFill - Distribution bar fill base.
 * @property {string} distDefault - Brand distribution fill.
 * @property {string} distPass - Success distribution fill.
 * @property {string} distWarn - Warning distribution fill.
 * @property {string} distFail - Failure distribution fill.
 * @property {string} distN - Distribution count.
 * @property {string} divider - Horizontal divider.
 * @property {string} section - Section caption.
 * @property {string} muted - Muted secondary text.
 * @property {string} empty - Neutral empty line.
 * @property {string} emptyFail - Error alert line.
 * @property {Readonly<Record<string, string>>} gateTone - Pass/fail/warn text tone per gate.
 * @interface IHarnessEvalResultsTheme
 * @memberOf module:harness-ui/evals/theme
 */
export interface IHarnessEvalResultsTheme {
  readonly root: string;
  readonly top: string;
  readonly crumb: string;
  readonly topTitle: string;
  readonly pill: string;
  readonly topSpacer: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly body: string;
  readonly tiles: string;
  readonly tile: string;
  readonly tileK: string;
  readonly tileV: string;
  readonly tileS: string;
  readonly card: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly cardBody: string;
  readonly table: string;
  readonly tableCell: string;
  readonly tableHeadCell: string;
  readonly bestRow: string;
  readonly runRow: string;
  readonly strong: string;
  readonly num: string;
  readonly mono: string;
  readonly grid: string;
  readonly chart: string;
  readonly chartCol: string;
  readonly chartBar: string;
  readonly chartBarPass: string;
  readonly chartLabel: string;
  readonly stack: string;
  readonly dist: string;
  readonly distLabel: string;
  readonly distBar: string;
  readonly distFill: string;
  readonly distDefault: string;
  readonly distPass: string;
  readonly distWarn: string;
  readonly distFail: string;
  readonly distN: string;
  readonly divider: string;
  readonly section: string;
  readonly muted: string;
  readonly empty: string;
  readonly emptyFail: string;
  readonly gateTone: Readonly<Record<string, string>>;
}

/** @description Tailwind classes consumed by the eval-results page. @const harnessEvalResultsTheme @type {IHarnessEvalResultsTheme} */
export const harnessEvalResultsTheme = {
  root: "dcf-harness-eval-results-page flex min-h-full flex-col bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-white",
  top: "sticky top-0 z-[1] flex flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-[18px] py-3 dark:border-gray-700 dark:bg-gray-900",
  crumb: EVAL_CRUMB,
  topTitle: EVAL_TOP_TITLE,
  pill: EVAL_PILL,
  topSpacer: "flex-1",
  button: EVAL_BUTTON,
  buttonPrimary: EVAL_BUTTON_PRIMARY,
  body: "mx-auto flex w-full max-w-[1120px] flex-col gap-3.5 px-[18px] pt-4 pb-7",
  tiles: "grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3",
  tile: `${EVAL_CARD} px-[15px] py-[13px]`,
  tileK: EVAL_TILE_LABEL,
  tileV: RESULT_TILE_VALUE,
  tileS: EVAL_TILE_SUB,
  card: EVAL_CARD,
  cardHead:
    "flex items-center gap-2 border-b border-gray-200 px-3.5 py-[11px] dark:border-gray-700",
  cardTitle: "m-0 text-[length:calc(var(--dcf-font-size)*12.5/14)] font-bold",
  cardBody: "p-3.5",
  table: "w-full border-collapse text-xs",
  tableCell: EVAL_TABLE_CELL,
  tableHeadCell: EVAL_TABLE_HEAD,
  bestRow: "bg-success-50 dark:bg-success-500/[0.12]",
  runRow: "cursor-pointer hover:bg-gray-50 dark:hover:bg-white/[0.06]",
  strong: "font-[650]",
  num: "text-right tabular-nums",
  mono: "font-mono",
  grid: "grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-3.5",
  chart: "flex h-[120px] items-end gap-1.5 px-3.5 py-3",
  chartCol: "flex h-full flex-1 flex-col items-center justify-end gap-1",
  chartBar: "min-h-[2px] w-full rounded-t-[5px] bg-primary-500 dark:bg-primary-400",
  chartBarPass: "min-h-[2px] w-full rounded-t-[5px] bg-success-600 dark:bg-success-400",
  chartLabel: "font-mono text-[length:calc(var(--dcf-font-size)*9/14)] text-gray-500 dark:text-gray-400",
  stack: "flex flex-col gap-2",
  dist: "flex items-center gap-[9px] text-[length:calc(var(--dcf-font-size)*11/14)]",
  distLabel: "w-[84px] flex-none",
  distBar: "h-2 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.08]",
  distFill: "block h-full",
  distDefault: "bg-primary-500 dark:bg-primary-400",
  distPass: "bg-success-600 dark:bg-success-400",
  distWarn: "bg-warning-600 dark:bg-warning-400",
  distFail: "bg-error-600 dark:bg-error-400",
  distN: "w-7 text-right font-mono text-gray-500 dark:text-gray-400",
  divider: "h-px bg-gray-200 dark:bg-gray-700",
  section:
    "m-0 text-[length:calc(var(--dcf-font-size)*11/14)] font-bold tracking-[0.06em] uppercase text-gray-500 dark:text-gray-400",
  muted: "text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400",
  empty: EVAL_EMPTY,
  emptyFail: EVAL_EMPTY_FAIL,
  gateTone: EVAL_TONES,
} as const satisfies IHarnessEvalResultsTheme;

const RUN_CASE_BASE =
  "flex w-full cursor-pointer items-center gap-[9px] border-0 border-b border-gray-200 bg-transparent px-3.5 py-[9px] text-left font-[inherit] text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-900 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500 dark:border-gray-700 dark:text-white dark:hover:bg-primary-500/[0.12] dark:focus-visible:outline-primary-400";

const RUN_CASE_ICON =
  "grid h-[18px] w-[18px] flex-none place-items-center rounded-full text-[length:calc(var(--dcf-font-size)*10/14)] font-bold";

const RUN_TAG =
  "inline-flex h-[18px] items-center rounded-[5px] px-[7px] text-[length:calc(var(--dcf-font-size)*10/14)] font-bold";

const RUN_PRE_BASE =
  "m-0 px-3 py-2.5 font-mono text-[length:calc(var(--dcf-font-size)*11/14)] leading-[1.55] break-words whitespace-pre-wrap";

/**
 * @description Tailwind class slots rendered by the eval-run execution page.
 * @summary Colours come from the palette; only the root keeps a stable non-BEM
 * `dcf-harness-eval-run-page` hook. Case-state, tag and pill tones are complete class
 * strings so the template selects one per state.
 * @property {string} root - Root page split and root hook.
 * @property {string} cases - Case rail column.
 * @property {string} casesHead - Case rail header column.
 * @property {string} casesTitle - Case rail title row.
 * @property {string} casesCounts - Pass/fail count row.
 * @property {string} casesScroll - Scrollable case list region.
 * @property {string} case - One case list button surface.
 * @property {string} caseActive - Selected case list button surface.
 * @property {string} caseIcon - Case status disc base.
 * @property {string} caseIconPass - Passing case status disc.
 * @property {string} caseIconFail - Failing case status disc.
 * @property {string} caseBody - Case item text column.
 * @property {string} caseId - Case identifier text.
 * @property {string} caseName - Case input summary text.
 * @property {string} caseScore - Case score text.
 * @property {string} main - Main detail column.
 * @property {string} top - Detail header row.
 * @property {string} crumb - Breadcrumb text.
 * @property {string} topTitle - Run title.
 * @property {string} pill - Status pill base without text colour.
 * @property {string} pillNeutral - Neutral pill with muted text.
 * @property {string} topSpacer - Toolbar spacer.
 * @property {string} button - Neutral library button surface.
 * @property {string} buttonPrimary - Primary library button surface.
 * @property {string} bar - Progress bar row.
 * @property {string} barLabel - Progress bar label.
 * @property {string} barTrack - Progress bar track.
 * @property {string} barFill - Progress bar fill.
 * @property {string} body - Scrollable trace region with focus outline.
 * @property {string} card - One trace card surface.
 * @property {string} cardHead - Trace card head row.
 * @property {string} cardTitle - Trace card title.
 * @property {string} cardBody - Trace card body column.
 * @property {string} panel - One input/output/graders panel.
 * @property {string} panelHead - Panel head row.
 * @property {string} tag - Tag base.
 * @property {string} tagInput - Input tag tone.
 * @property {string} tagModel - Model output tag tone.
 * @property {string} tagGraders - Graders tag tone.
 * @property {string} code - Code block surface.
 * @property {string} codeFail - Failing code block surface.
 * @property {string} help - Helper/note line.
 * @property {string} grade - One grader row.
 * @property {string} gradeReason - Grader reason text.
 * @property {string} gradeScore - Grader score text.
 * @property {string} gradeTotal - Total score row divider.
 * @property {string} table - Trace table typography.
 * @property {string} tableCell - Trace table cell.
 * @property {string} tableHeadCell - Trace table header cell.
 * @property {string} num - Right-aligned numeric cell.
 * @property {string} empty - Neutral empty line.
 * @property {string} emptyFail - Error alert line.
 * @property {Readonly<Record<string, string>>} gateTone - Pass/fail/warn text tone per gate.
 * @interface IHarnessEvalRunTheme
 * @memberOf module:harness-ui/evals/theme
 */
export interface IHarnessEvalRunTheme {
  readonly root: string;
  readonly cases: string;
  readonly casesHead: string;
  readonly casesTitle: string;
  readonly casesCounts: string;
  readonly casesScroll: string;
  readonly case: string;
  readonly caseActive: string;
  readonly caseIcon: string;
  readonly caseIconPass: string;
  readonly caseIconFail: string;
  readonly caseBody: string;
  readonly caseId: string;
  readonly caseName: string;
  readonly caseScore: string;
  readonly main: string;
  readonly top: string;
  readonly crumb: string;
  readonly topTitle: string;
  readonly pill: string;
  readonly pillNeutral: string;
  readonly topSpacer: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly bar: string;
  readonly barLabel: string;
  readonly barTrack: string;
  readonly barFill: string;
  readonly body: string;
  readonly card: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly cardBody: string;
  readonly panel: string;
  readonly panelHead: string;
  readonly tag: string;
  readonly tagInput: string;
  readonly tagModel: string;
  readonly tagGraders: string;
  readonly code: string;
  readonly codeFail: string;
  readonly help: string;
  readonly grade: string;
  readonly gradeReason: string;
  readonly gradeScore: string;
  readonly gradeTotal: string;
  readonly table: string;
  readonly tableCell: string;
  readonly tableHeadCell: string;
  readonly num: string;
  readonly empty: string;
  readonly emptyFail: string;
  readonly gateTone: Readonly<Record<string, string>>;
}

/** @description Tailwind classes consumed by the eval-run page. @const harnessEvalRunTheme @type {IHarnessEvalRunTheme} */
export const harnessEvalRunTheme = {
  root: "dcf-harness-eval-run-page flex h-full min-h-0 bg-gray-50 text-gray-900 max-[820px]:flex-col dark:bg-gray-950 dark:text-white",
  cases:
    "flex min-h-0 w-[320px] flex-none flex-col border-r border-gray-200 bg-white max-[820px]:max-h-[38%] max-[820px]:w-auto max-[820px]:border-r-0 max-[820px]:border-b dark:border-gray-700 dark:bg-gray-900",
  casesHead:
    "flex flex-col gap-1.5 border-b border-gray-200 px-3.5 py-3 dark:border-gray-700",
  casesTitle: "flex items-center justify-between text-[length:calc(var(--dcf-font-size)*12.5/14)] font-bold",
  casesCounts: "flex gap-1.5",
  casesScroll: "flex-1 overflow-auto",
  case: RUN_CASE_BASE,
  caseActive:
    "flex w-full cursor-pointer items-center gap-[9px] border-0 border-b border-gray-200 bg-primary-50 px-3.5 py-[9px] text-left font-[inherit] text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-900 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-primary-500/[0.12] dark:text-white dark:hover:bg-primary-500/[0.12] dark:focus-visible:outline-primary-400",
  caseIcon: RUN_CASE_ICON,
  caseIconPass: `${RUN_CASE_ICON} bg-success-50 text-success-700 dark:bg-success-500/[0.12] dark:text-success-400`,
  caseIconFail: `${RUN_CASE_ICON} bg-error-50 text-error-700 dark:bg-error-500/[0.12] dark:text-error-400`,
  caseBody: "flex min-w-0 flex-1 flex-col",
  caseId: "font-mono text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-600 dark:text-gray-300",
  caseName: "truncate",
  caseScore: "font-mono text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-600 dark:text-gray-300",
  main: "flex min-h-0 min-w-0 flex-1 flex-col",
  top: EVAL_TOP,
  crumb: EVAL_CRUMB,
  topTitle: EVAL_TOP_TITLE,
  pill: EVAL_PILL,
  pillNeutral: EVAL_PILL_NEUTRAL,
  topSpacer: "flex-1",
  button: EVAL_BUTTON,
  buttonPrimary: EVAL_BUTTON_PRIMARY,
  bar: "flex flex-wrap items-center gap-3 border-b border-gray-200 bg-white px-[18px] py-2.5 dark:border-gray-700 dark:bg-gray-900",
  barLabel: "text-[length:calc(var(--dcf-font-size)*11/14)] tabular-nums",
  barTrack: "h-2 min-w-[120px] flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.08]",
  barFill: "block h-full bg-success-600 dark:bg-success-400",
  body: "flex flex-1 flex-col gap-3.5 overflow-auto px-[18px] pt-4 pb-6 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400",
  card: EVAL_CARD,
  cardHead:
    "flex items-center gap-2 border-b border-gray-200 px-3.5 py-[11px] dark:border-gray-700",
  cardTitle: "m-0 text-[length:calc(var(--dcf-font-size)*12.5/14)] font-bold",
  cardBody: "flex flex-col gap-3 p-3.5",
  panel:
    "rounded-[10px] border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-white/[0.02]",
  panelHead:
    "m-0 flex items-center gap-2 border-b border-gray-200 px-3 py-[9px] text-xs font-bold dark:border-gray-700",
  tag: RUN_TAG,
  tagInput: `${RUN_TAG} bg-primary-50 text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-400`,
  tagModel: `${RUN_TAG} bg-success-50 text-success-700 dark:bg-success-500/[0.12] dark:text-success-400`,
  tagGraders: `${RUN_TAG} bg-warning-50 text-warning-700 dark:bg-warning-500/[0.12] dark:text-warning-400`,
  code: RUN_PRE_BASE,
  codeFail: `${RUN_PRE_BASE} bg-error-50 dark:bg-error-500/[0.12]`,
  help: "m-0 px-3 pb-2.5 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400",
  grade:
    "flex items-center gap-[9px] border-b border-dashed border-gray-200 px-3 py-2 text-[length:calc(var(--dcf-font-size)*11.5/14)] last:border-b-0 dark:border-gray-700",
  gradeReason: "flex-1 text-gray-500 dark:text-gray-400",
  gradeScore: "font-mono font-bold",
  gradeTotal: "border-t border-gray-200 dark:border-gray-700",
  table: "w-full border-collapse text-xs",
  tableCell: EVAL_TABLE_CELL,
  tableHeadCell: EVAL_TABLE_HEAD,
  num: "text-right tabular-nums",
  empty: EVAL_EMPTY,
  emptyFail: EVAL_EMPTY_FAIL,
  gateTone: EVAL_TONES,
} as const satisfies IHarnessEvalRunTheme;

const PROMPT_PRE_BASE =
  "m-0 rounded-lg border px-2.5 py-[9px] font-mono text-[length:calc(var(--dcf-font-size)*10.5/14)] leading-[1.55] break-words whitespace-pre-wrap";

const PROMPT_TEXTAREA =
  "mt-1.5 min-h-16 w-full resize-y rounded-[7px] border border-gray-300 bg-white px-2 py-[7px] font-mono text-[length:calc(var(--dcf-font-size)*10.5/14)] leading-[1.5] text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300 dark:focus:ring-primary-300/20";

const PROMPT_BUTTON_GHOST =
  "inline-flex min-h-7 cursor-pointer items-center justify-center self-start rounded-[7px] border border-gray-200 bg-transparent px-[11px] font-[inherit] text-xs text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-transparent dark:text-white dark:hover:bg-white/[0.08] dark:focus-visible:outline-primary-400";

const PROMPT_CHIP =
  "inline-flex h-6 cursor-pointer items-center rounded-full border border-gray-200 bg-transparent px-[9px] font-[inherit] text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-900 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-600 dark:text-white dark:focus-visible:outline-primary-400";

const PROMPT_VARIANT =
  "mb-2 rounded-[9px] border border-l-[3px] border-gray-200 px-2.5 py-[9px] dark:border-gray-700 dark:bg-white/[0.03]";

/**
 * @description Tailwind class slots rendered by the prompt-evaluation page.
 * @summary Colours come from the palette; only the root keeps a stable non-BEM
 * `dcf-harness-prompt-eval-page` hook. Variant, output and pill tones are complete class
 * strings selected per state.
 * @property {string} root - Root page column and root hook.
 * @property {string} top - Page header row.
 * @property {string} crumb - Breadcrumb text.
 * @property {string} topTitle - Prompt evaluation title.
 * @property {string} pill - Pill base without text colour.
 * @property {string} pillNeutral - Neutral pill with muted text.
 * @property {string} pillBrand - Brand pill tone.
 * @property {string} topSpacer - Toolbar spacer.
 * @property {string} button - Neutral library button surface.
 * @property {string} buttonPrimary - Primary library button surface.
 * @property {string} buttonGhost - Quiet ghost library button surface.
 * @property {string} grid - Rail and workspace split.
 * @property {string} left - Prompt rail column.
 * @property {string} leftBody - Prompt rail body column.
 * @property {string} right - Focusable workspace scroll region.
 * @property {string} body - Workspace body column.
 * @property {string} entry - Entry breadcrumb notice.
 * @property {string} field - One rail field column.
 * @property {string} label - Rail field label.
 * @property {string} prompt - Base prompt block.
 * @property {string} variant - First variant card surface.
 * @property {string} variantAlt - Alternate variant card surface.
 * @property {string} variantRow - Variant headline row.
 * @property {string} variantBadge - Variant letter badge.
 * @property {string} variantName - Variant name caption.
 * @property {string} variantInput - Variant prompt textarea surface.
 * @property {string} chips - Model chip row.
 * @property {string} chip - Inactive model chip button.
 * @property {string} chipActive - Selected model chip button.
 * @property {string} value - Monospace rail value.
 * @property {string} tiles - KPI tiles grid.
 * @property {string} tile - One KPI tile surface.
 * @property {string} tileK - Tile label.
 * @property {string} tileV - Tile value.
 * @property {string} tileS - Tile sub line.
 * @property {string} card - One section card surface.
 * @property {string} cardHead - Card header row.
 * @property {string} cardTitle - Card title.
 * @property {string} cardBody - Card body padding.
 * @property {string} table - Comparison table typography.
 * @property {string} tableCell - Comparison table cell.
 * @property {string} tableHeadCell - Comparison table header cell.
 * @property {string} bestRow - Leading result row surface.
 * @property {string} runRow - Candidate result row hover surface.
 * @property {string} strong - Strong emphasis text.
 * @property {string} mono - Monospace text.
 * @property {string} num - Right-aligned numeric cell.
 * @property {string} grid2 - Case detail and regressions grid.
 * @property {string} stack - Vertical stack inside the case card.
 * @property {string} diff - Diff block surface.
 * @property {string} diffAdd - Added diff line tone.
 * @property {string} diffDel - Removed diff line tone.
 * @property {string} out - Neutral output block.
 * @property {string} outFail - Failing output block border tone.
 * @property {string} outPass - Passing output block border tone.
 * @property {string} outputs - Baseline and variant outputs grid.
 * @property {string} reg - One regression row.
 * @property {string} regDelta - Regression delta text.
 * @property {string} regReason - Regression reason text.
 * @property {string} actions - Card action row.
 * @property {string} muted - Muted secondary text.
 * @property {string} empty - Neutral empty line.
 * @property {string} error - Error alert surface.
 * @property {Readonly<Record<string, string>>} gateTone - Pass/fail/warn text tone per gate.
 * @interface IHarnessPromptEvalTheme
 * @memberOf module:harness-ui/evals/theme
 */
export interface IHarnessPromptEvalTheme {
  readonly root: string;
  readonly top: string;
  readonly crumb: string;
  readonly topTitle: string;
  readonly pill: string;
  readonly pillNeutral: string;
  readonly pillBrand: string;
  readonly topSpacer: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly buttonGhost: string;
  readonly grid: string;
  readonly left: string;
  readonly leftBody: string;
  readonly right: string;
  readonly body: string;
  readonly entry: string;
  readonly field: string;
  readonly label: string;
  readonly prompt: string;
  readonly variant: string;
  readonly variantAlt: string;
  readonly variantRow: string;
  readonly variantBadge: string;
  readonly variantName: string;
  readonly variantInput: string;
  readonly chips: string;
  readonly chip: string;
  readonly chipActive: string;
  readonly value: string;
  readonly tiles: string;
  readonly tile: string;
  readonly tileK: string;
  readonly tileV: string;
  readonly tileS: string;
  readonly card: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly cardBody: string;
  readonly table: string;
  readonly tableCell: string;
  readonly tableHeadCell: string;
  readonly bestRow: string;
  readonly runRow: string;
  readonly strong: string;
  readonly mono: string;
  readonly num: string;
  readonly grid2: string;
  readonly stack: string;
  readonly diff: string;
  readonly diffAdd: string;
  readonly diffDel: string;
  readonly out: string;
  readonly outFail: string;
  readonly outPass: string;
  readonly outputs: string;
  readonly reg: string;
  readonly regDelta: string;
  readonly regReason: string;
  readonly actions: string;
  readonly muted: string;
  readonly empty: string;
  readonly error: string;
  readonly gateTone: Readonly<Record<string, string>>;
}

/** @description Tailwind classes consumed by the prompt-evaluation page. @const harnessPromptEvalTheme @type {IHarnessPromptEvalTheme} */
export const harnessPromptEvalTheme = {
  root: "dcf-harness-prompt-eval-page flex h-full min-h-0 flex-col bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-white",
  top: EVAL_TOP,
  crumb: EVAL_CRUMB,
  topTitle: EVAL_TOP_TITLE,
  pill: EVAL_PILL,
  pillNeutral: EVAL_PILL_NEUTRAL,
  pillBrand:
    "inline-flex h-[18px] items-center rounded-md bg-primary-50 px-2 text-[length:calc(var(--dcf-font-size)*10.5/14)] font-[650] text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-400",
  topSpacer: "flex-1",
  button: EVAL_BUTTON,
  buttonPrimary: EVAL_BUTTON_PRIMARY,
  buttonGhost: PROMPT_BUTTON_GHOST,
  grid: "flex min-h-0 flex-1 max-[900px]:flex-col",
  left: "w-[360px] flex-none overflow-auto border-r border-gray-200 bg-white max-[900px]:max-h-[45%] max-[900px]:w-auto max-[900px]:border-r-0 max-[900px]:border-b dark:border-gray-700 dark:bg-gray-900",
  leftBody: "flex flex-col gap-3.5 px-4 py-3.5",
  right:
    "min-w-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400",
  body: "mx-auto flex w-full max-w-[1120px] flex-col gap-3.5 px-[18px] pt-4 pb-7",
  entry:
    "m-0 rounded-lg border border-dashed border-gray-200 bg-gray-50 px-2.5 py-[7px] text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:border-gray-700 dark:bg-white/[0.02] dark:text-gray-400",
  field: "flex flex-col gap-[7px]",
  label:
    "m-0 text-[length:calc(var(--dcf-font-size)*10/14)] font-bold tracking-[0.05em] uppercase text-gray-500 dark:text-gray-400",
  prompt:
    "m-0 rounded-[9px] border border-gray-200 bg-gray-50 px-[11px] py-2.5 font-mono text-[length:calc(var(--dcf-font-size)*11/14)] leading-[1.6] break-words whitespace-pre-wrap dark:border-gray-700 dark:bg-white/[0.02]",
  variant: `${PROMPT_VARIANT} border-l-primary-500 bg-white dark:border-l-primary-500`,
  variantAlt: `${PROMPT_VARIANT} border-l-primary-400 bg-white dark:border-l-primary-400`,
  variantRow: "flex items-center gap-[7px]",
  variantBadge:
    "inline-grid h-[18px] w-[18px] place-items-center rounded-full bg-gray-100 text-[length:calc(var(--dcf-font-size)*9/14)] font-bold dark:bg-white/[0.08]",
  variantName: "text-[length:calc(var(--dcf-font-size)*11.5/14)] font-[650]",
  variantInput: PROMPT_TEXTAREA,
  chips: "flex flex-wrap gap-1.5",
  chip: PROMPT_CHIP,
  chipActive:
    "inline-flex h-6 cursor-pointer items-center rounded-full border border-transparent bg-primary-500 px-[9px] font-[inherit] text-[length:calc(var(--dcf-font-size)*11/14)] text-white focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-transparent dark:bg-primary-500 dark:text-gray-950 dark:focus-visible:outline-primary-400",
  value: "m-0 font-mono text-xs",
  tiles: "grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3",
  tile: `${EVAL_CARD} px-3.5 py-3`,
  tileK: EVAL_TILE_LABEL,
  tileV: "mt-1 mb-0 text-xl font-[750]",
  tileS: EVAL_TILE_SUB,
  card: EVAL_CARD,
  cardHead:
    "flex items-center gap-2 border-b border-gray-200 px-3.5 py-[11px] dark:border-gray-700",
  cardTitle: "m-0 text-[length:calc(var(--dcf-font-size)*12.5/14)] font-bold",
  cardBody: "p-3.5",
  table: "w-full border-collapse text-xs",
  tableCell: EVAL_TABLE_CELL,
  tableHeadCell: EVAL_TABLE_HEAD,
  bestRow: "bg-success-50 dark:bg-success-500/[0.12]",
  runRow: "hover:bg-gray-50 dark:hover:bg-white/[0.06]",
  strong: "font-[650]",
  mono: "font-mono",
  num: "text-right tabular-nums",
  grid2: "grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-3.5",
  stack: "flex flex-col gap-2.5",
  diff: `${PROMPT_PRE_BASE} border-gray-200 dark:border-gray-700`,
  diffAdd: "bg-success-50 text-success-700 dark:bg-success-500/[0.12] dark:text-success-400",
  diffDel: "bg-error-50 text-error-700 dark:bg-error-500/[0.12] dark:text-error-400",
  out: `${PROMPT_PRE_BASE} border-gray-200 dark:border-gray-700`,
  outFail: `${PROMPT_PRE_BASE} border-error-600 dark:border-error-400`,
  outPass: `${PROMPT_PRE_BASE} border-success-600 dark:border-success-400`,
  outputs: "grid grid-cols-2 gap-2.5 max-[900px]:grid-cols-1",
  reg: "flex items-center gap-2 border-b border-dashed border-gray-200 py-1.5 text-[length:calc(var(--dcf-font-size)*11/14)] dark:border-gray-700",
  regDelta: "font-mono text-error-700 dark:text-error-400",
  regReason: "text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400",
  actions: "mt-2.5 flex flex-wrap gap-2",
  muted: "text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400",
  empty: "p-3.5 text-center text-xs text-gray-500 dark:text-gray-400",
  error:
    "m-0 rounded-lg border border-error-600 bg-error-50 px-3 py-2.5 text-xs text-gray-900 dark:border-error-400 dark:bg-error-500/10 dark:text-white",
  gateTone: EVAL_TONES,
} as const satisfies IHarnessPromptEvalTheme;
