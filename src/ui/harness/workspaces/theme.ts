/**
 * @module harness-ui/workspaces/theme
 * @description Tailwind class slots of the harness workspace session page.
 * @summary Holds the class strings rendered by
 * {@link HarnessWorkspaceSessionPage}. Every slot is a plain Tailwind class string;
 * a colour utility carries its `dark:` counterpart in the same string and every
 * colour comes from the library palette.
 */

/**
 * @description Tailwind class slots rendered by the workspace session page.
 * @summary State variants (`sessionActive`, `msgUser`, `tabActive`, `pillDone`,
 * `pillError`, `diffAdd`, `diffDel`, `diffFile`) are complete class strings chosen
 * by the template so no competing utility is stacked on one element.
 * @property {string} root - Page column layout, padding and base text palette.
 * @property {string} header - Workspace header row.
 * @property {string} heading - Title, path and back link column.
 * @property {string} back - Back link to the workspace list.
 * @property {string} title - Workspace or session title.
 * @property {string} path - Workspace path line.
 * @property {string} chips - Header chips row.
 * @property {string} chip - One metadata chip.
 * @property {string} chipLink - One navigable chip link.
 * @property {string} chipMono - Monospace fragment inside a chip.
 * @property {string} layout - Three-column body layout with responsive collapse.
 * @property {string} sessions - Sessions navigation column.
 * @property {string} transcript - Transcript region.
 * @property {string} inspector - Inspector column.
 * @property {string} sectionTitle - Section heading.
 * @property {string} panelTitle - Inspector panel heading.
 * @property {string} list - Vertical list reset.
 * @property {string} checks - Wrapping pill list reset.
 * @property {string} session - One session selector button.
 * @property {string} sessionActive - Active session selector button.
 * @property {string} sessionTitle - Session title text.
 * @property {string} sessionMeta - Session status meta text.
 * @property {string} msg - One transcript message surface.
 * @property {string} msgUser - User transcript message surface.
 * @property {string} msgHead - Message author and time row.
 * @property {string} who - Message author label.
 * @property {string} time - Message time label.
 * @property {string} bubble - Message text bubble.
 * @property {string} reasoning - Reasoning disclosure block.
 * @property {string} reasoningSummary - Reasoning disclosure summary.
 * @property {string} tool - Tool card surface.
 * @property {string} toolHead - Tool card header row.
 * @property {string} toolName - Tool name.
 * @property {string} pill - Neutral status pill.
 * @property {string} pillDone - Passed/completed status pill.
 * @property {string} pillError - Failed status pill.
 * @property {string} pre - Tool input/output preformatted block.
 * @property {string} diff - Inline diff container.
 * @property {string} diffRow - Plain diff row.
 * @property {string} diffAdd - Added diff row.
 * @property {string} diffDel - Removed diff row.
 * @property {string} diffFile - File header diff row.
 * @property {string} pending - Pending-turn status line.
 * @property {string} tabs - Inspector tablist row.
 * @property {string} tab - Inactive inspector tab.
 * @property {string} tabActive - Active inspector tab.
 * @property {string} panel - Inspector tab panel.
 * @property {string} changedRow - One changed-file row.
 * @property {string} changedPath - Changed file path.
 * @property {string} countAdd - Added line count.
 * @property {string} countDel - Removed line count.
 * @property {string} cost - One cost total row.
 * @property {string} costLabel - Cost total label.
 * @property {string} costMeta - Cost calls/currency meta.
 * @property {string} bars - Token usage bars stack.
 * @property {string} barRow - One token usage bar row.
 * @property {string} barName - Token kind label.
 * @property {string} bar - Token bar track.
 * @property {string} barInput - Input token bar fill.
 * @property {string} barOutput - Output token bar fill.
 * @property {string} barReasoning - Reasoning token bar fill.
 * @property {readonly string[]} barWidth - Precompiled width utilities in 5% steps (index 0..20).
 * @property {string} barValue - Token count value.
 * @property {string} state - Neutral state/status message.
 * @property {string} stateError - Error state message.
 * @property {string} empty - Empty state message.
 * @interface IHarnessWorkspaceSessionTheme
 * @memberOf module:harness-ui/workspaces/theme
 */
export interface IHarnessWorkspaceSessionTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly back: string;
  readonly title: string;
  readonly path: string;
  readonly chips: string;
  readonly chip: string;
  readonly chipLink: string;
  readonly chipMono: string;
  readonly layout: string;
  readonly sessions: string;
  readonly transcript: string;
  readonly inspector: string;
  readonly sectionTitle: string;
  readonly panelTitle: string;
  readonly list: string;
  readonly checks: string;
  readonly session: string;
  readonly sessionActive: string;
  readonly sessionTitle: string;
  readonly sessionMeta: string;
  readonly msg: string;
  readonly msgUser: string;
  readonly msgHead: string;
  readonly who: string;
  readonly time: string;
  readonly bubble: string;
  readonly reasoning: string;
  readonly reasoningSummary: string;
  readonly tool: string;
  readonly toolHead: string;
  readonly toolName: string;
  readonly pill: string;
  readonly pillDone: string;
  readonly pillError: string;
  readonly pre: string;
  readonly diff: string;
  readonly diffRow: string;
  readonly diffAdd: string;
  readonly diffDel: string;
  readonly diffFile: string;
  readonly pending: string;
  readonly tabs: string;
  readonly tab: string;
  readonly tabActive: string;
  readonly panel: string;
  readonly changedRow: string;
  readonly changedPath: string;
  readonly countAdd: string;
  readonly countDel: string;
  readonly cost: string;
  readonly costLabel: string;
  readonly costMeta: string;
  readonly bars: string;
  readonly barRow: string;
  readonly barName: string;
  readonly bar: string;
  readonly barInput: string;
  readonly barOutput: string;
  readonly barReasoning: string;
  readonly barWidth: readonly string[];
  readonly barValue: string;
  readonly state: string;
  readonly stateError: string;
  readonly empty: string;
}

const REGION =
  'min-h-0 min-w-0 overflow-auto rounded-[0.625rem] border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-white/[0.03]';

const SESSION_BASE =
  'flex min-h-9 w-full cursor-pointer flex-col items-start gap-0.5 rounded-[0.5rem] border px-2 py-1.5 text-left font-[inherit] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2';

/**
 * @description Theme of the workspace session page.
 * @summary `as const satisfies` keeps the class strings literal while the compiler
 * enforces that every slot of {@link IHarnessWorkspaceSessionTheme} is covered.
 * @const harnessWorkspaceSessionTheme
 * @type {IHarnessWorkspaceSessionTheme}
 * @memberOf module:harness-ui/workspaces/theme
 */
export const harnessWorkspaceSessionTheme = {
  root: 'flex h-full flex-col gap-3 p-3 text-gray-900 dark:text-white',
  header: 'flex flex-wrap items-start justify-between gap-3',
  heading: 'flex min-w-0 flex-col gap-0.5',
  back:
    'text-[0.78rem] text-primary-600 no-underline hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-primary-400 dark:focus-visible:outline-primary-400',
  title: 'm-0 mt-0.5 text-[1.2rem] font-semibold',
  path: 'm-0 mt-0.5 break-all font-mono text-xs text-gray-500 dark:text-gray-400',
  chips: 'flex flex-wrap items-center gap-1.5',
  chip:
    'inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs text-gray-700 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-200',
  chipLink:
    'inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs text-primary-600 no-underline hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-white/[0.03] dark:text-primary-400 dark:focus-visible:outline-primary-400',
  chipMono: 'font-mono text-gray-500 dark:text-gray-400',
  layout:
    'grid min-h-0 flex-1 grid-cols-[minmax(180px,240px)_minmax(0,1fr)_minmax(240px,320px)] gap-3 max-[1100px]:grid-cols-[minmax(160px,200px)_minmax(0,1fr)] max-[640px]:grid-cols-[minmax(0,1fr)]',
  sessions: `${REGION} flex flex-col gap-2`,
  transcript: `${REGION} flex flex-col gap-3`,
  inspector:
    'flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-[0.625rem] border border-gray-200 bg-white p-2 max-[1100px]:col-span-full max-[1100px]:max-h-[320px] dark:border-gray-700 dark:bg-white/[0.03]',
  sectionTitle: 'm-0 text-[0.85rem] font-semibold text-gray-900 dark:text-white',
  panelTitle: 'm-0 text-[0.85rem] font-semibold text-gray-900 dark:text-white',
  list: 'm-0 flex list-none flex-col gap-1 p-0',
  checks: 'm-0 flex list-none flex-row flex-wrap gap-1 p-0',
  session: `${SESSION_BASE} border-transparent bg-transparent text-gray-900 hover:bg-gray-100 focus-visible:outline-primary-500 dark:text-white dark:hover:bg-white/10 dark:focus-visible:outline-primary-400`,
  sessionActive: `${SESSION_BASE} border-primary-500 bg-primary-50 text-gray-900 hover:bg-primary-50 focus-visible:outline-primary-500 dark:border-primary-400 dark:bg-primary-500/[0.12] dark:text-white dark:hover:bg-primary-500/[0.12] dark:focus-visible:outline-primary-400`,
  sessionTitle: 'text-[0.85rem] font-medium',
  sessionMeta: 'text-[0.7rem] text-gray-500 dark:text-gray-400',
  msg: 'flex flex-col gap-1.5 rounded-[0.625rem] bg-gray-50 p-2 dark:bg-white/[0.04]',
  msgUser: 'flex flex-col gap-1.5 rounded-[0.625rem] bg-primary-50 p-2 dark:bg-primary-500/[0.12]',
  msgHead: 'flex items-baseline gap-1.5',
  who: 'text-[0.78rem] font-semibold',
  time: 'text-[0.68rem] text-gray-500 dark:text-gray-400',
  bubble: 'm-0 break-words whitespace-pre-wrap text-[0.85rem] leading-[1.55]',
  reasoning: 'text-[0.8rem] text-gray-700 dark:text-gray-300',
  reasoningSummary: 'cursor-pointer font-medium',
  tool: 'overflow-hidden rounded-[0.5rem] border border-gray-200 dark:border-gray-700',
  toolHead: 'flex items-center justify-between gap-2 bg-gray-50 px-2 py-1.5 text-xs dark:bg-white/[0.04]',
  toolName: 'font-mono font-semibold',
  pill:
    'inline-flex items-center rounded-full bg-gray-100 px-1.5 py-0.5 text-[0.68rem] font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-200',
  pillDone:
    'inline-flex items-center rounded-full bg-gray-100 px-1.5 py-0.5 text-[0.68rem] font-semibold text-success-700 dark:bg-white/10 dark:text-success-400',
  pillError:
    'inline-flex items-center rounded-full bg-gray-100 px-1.5 py-0.5 text-[0.68rem] font-semibold text-error-700 dark:bg-white/10 dark:text-error-400',
  pre: 'm-0 max-h-[220px] overflow-auto break-words whitespace-pre-wrap border-t border-gray-200 p-2 font-mono text-[0.72rem] dark:border-gray-700',
  diff: 'max-h-[240px] overflow-auto border-t border-gray-200 font-mono text-[0.72rem] dark:border-gray-700',
  diffRow: 'whitespace-pre px-2',
  diffAdd: 'whitespace-pre bg-success-50 px-2 text-success-700 dark:bg-success-500/15 dark:text-success-400',
  diffDel: 'whitespace-pre bg-error-50 px-2 text-error-700 dark:bg-error-500/15 dark:text-error-400',
  diffFile: 'whitespace-pre px-2 font-semibold text-gray-500 dark:text-gray-400',
  pending: 'm-0 text-[0.78rem] text-gray-500 dark:text-gray-400',
  tabs: 'flex flex-wrap gap-0.5 border-b border-gray-200 pb-2 dark:border-gray-700',
  tab:
    'cursor-pointer rounded-[0.5rem] border border-transparent bg-transparent px-2 py-1 font-[inherit] text-xs font-semibold text-gray-700 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-gray-300 dark:focus-visible:outline-primary-400',
  tabActive:
    'cursor-pointer rounded-[0.5rem] border border-gray-200 bg-gray-50 px-2 py-1 font-[inherit] text-xs font-semibold text-gray-900 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-white/[0.06] dark:text-white dark:focus-visible:outline-primary-400',
  panel: 'flex min-h-0 flex-col gap-2 overflow-auto',
  changedRow: 'flex items-center gap-1.5 text-[0.78rem]',
  changedPath: 'flex-1 break-all font-mono',
  countAdd: 'text-success-700 dark:text-success-400',
  countDel: 'text-error-700 dark:text-error-400',
  cost: 'flex items-center justify-between gap-1.5 text-[0.78rem]',
  costLabel: 'inline-flex items-baseline gap-1 font-medium',
  costMeta: 'text-[0.7rem] font-normal text-gray-500 dark:text-gray-400',
  bars: 'flex flex-col gap-1.5',
  barRow: 'flex items-center gap-1.5 text-[0.72rem]',
  barName: 'w-[68px] text-gray-500 dark:text-gray-400',
  bar: 'h-1.5 flex-1 overflow-hidden rounded-[4px] bg-gray-100 dark:bg-gray-800',
  barInput: 'block h-full bg-primary-500 dark:bg-primary-400',
  barOutput: 'block h-full bg-success-500 dark:bg-success-400',
  barReasoning: 'block h-full bg-warning-500 dark:bg-warning-400',
  barWidth: [
    'w-[0%]',
    'w-[5%]',
    'w-[10%]',
    'w-[15%]',
    'w-[20%]',
    'w-[25%]',
    'w-[30%]',
    'w-[35%]',
    'w-[40%]',
    'w-[45%]',
    'w-[50%]',
    'w-[55%]',
    'w-[60%]',
    'w-[65%]',
    'w-[70%]',
    'w-[75%]',
    'w-[80%]',
    'w-[85%]',
    'w-[90%]',
    'w-[95%]',
    'w-full',
  ],
  barValue: 'w-[52px] text-right font-mono',
  state: 'rounded-[0.625rem] p-3 text-center text-gray-500 dark:text-gray-400',
  stateError: 'rounded-[0.625rem] p-3 text-center text-error-700 dark:text-error-400',
  empty: 'm-0 text-[0.8rem] text-gray-500 dark:text-gray-400',
} as const satisfies IHarnessWorkspaceSessionTheme;
