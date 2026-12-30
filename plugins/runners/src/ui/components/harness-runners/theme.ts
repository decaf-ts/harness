/**
 * @module harness-ui/runners/theme
 * @description Tailwind class slots of the harness agent-runners page.
 * @summary Holds the class strings rendered by the runners page. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string, and every colour comes from the library palette.
 */
import type { HarnessRunnerHealthState } from '@decaf-ts/harness-core/ui/common';

/**
 * @description Tailwind class slots rendered by the runners page.
 * @summary Colors come from the palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `warning-*`, `error-*`); there is no off-palette hex. The state maps (`badgeTone`,
 * `stateTone`, `checkValueTone`, `pillTone`) are keyed by the rendered state so each
 * state paints its own tone. Only the root keeps a stable non-BEM
 * `dcf-harness-runners-page` hook.
 * @property {string} root - Page column and its root hook.
 * @property {string} header - Page header row.
 * @property {string} heading - Title/subtitle column.
 * @property {string} title - Page title.
 * @property {string} subtitle - Page subtitle.
 * @property {string} actions - Header actions row.
 * @property {string} count - Runner count badge.
 * @property {string} button - Library button surface and focus ring.
 * @property {string} quietButton - Quiet refresh button surface and focus ring.
 * @property {string} flow - Routing flow panel surface.
 * @property {string} flowHead - Flow header row.
 * @property {string} flowTitle - Flow title.
 * @property {string} flowHint - Flow hint.
 * @property {string} flowSteps - Flow steps list.
 * @property {string} flowStep - One flow step chip.
 * @property {string} error - Error banner surface.
 * @property {string} errorMessage - Error banner headline.
 * @property {string} errorDetail - Error banner detail.
 * @property {string} empty - Empty/loading notice surface.
 * @property {string} cards - Runner cards grid.
 * @property {string} card - One runner card list item.
 * @property {string} cardArticle - One runner card surface.
 * @property {string} cardHeader - Card header row.
 * @property {string} cardTitle - Card title.
 * @property {string} cardBadges - Card badge row.
 * @property {string} badge - Health badge base.
 * @property {Readonly<Record<HarnessRunnerHealthState, string>>} badgeTone - Health badge tone per state.
 * @property {string} assignedBadge - Assigned badge tone.
 * @property {string} cardId - Runner id code.
 * @property {string} description - Runner description.
 * @property {string} spec - Specification list reset.
 * @property {string} specRow - One specification row.
 * @property {string} specTerm - Specification term.
 * @property {string} specValue - Specification value.
 * @property {string} block - Capabilities block column.
 * @property {string} blockTitle - Capabilities block title.
 * @property {string} status - Status list reset.
 * @property {string} statusRow - One status row.
 * @property {string} statusTerm - Status term.
 * @property {string} statusValue - Status value column.
 * @property {string} state - State text base.
 * @property {Readonly<Record<string, string>>} stateTone - State text tone per state value.
 * @property {string} timestamp - Timestamp code.
 * @property {string} reasons - Health reasons list.
 * @property {string} chips - Chips list reset.
 * @property {string} chip - One capability/credential chip.
 * @property {string} chipMissing - Missing credential chip modifier.
 * @property {string} code - Inline code typography.
 * @property {string} muted - Muted secondary text.
 * @property {string} controls - Card action row.
 * @property {string} test - Readiness panel surface.
 * @property {string} testHead - Readiness header row.
 * @property {string} testTitle - Readiness title.
 * @property {string} testHint - Readiness hint.
 * @property {string} testRows - Readiness rows list.
 * @property {string} testRow - One readiness row.
 * @property {string} testName - Readiness runner name.
 * @property {string} testChecks - Readiness checks group.
 * @property {string} testCheck - One readiness check chip.
 * @property {string} testCheckLabel - Check label.
 * @property {string} testCheckValue - Check value base.
 * @property {Readonly<Record<string, string>>} checkValueTone - Check value tone per check state.
 * @property {string} testPill - Readiness pill base.
 * @property {Readonly<Record<string, string>>} pillTone - Readiness pill tone per row state.
 * @interface IHarnessRunnersTheme
 * @memberOf module:harness-ui/runners/theme
 */
export interface IHarnessRunnersTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly subtitle: string;
  readonly actions: string;
  readonly count: string;
  readonly button: string;
  readonly quietButton: string;
  readonly flow: string;
  readonly flowHead: string;
  readonly flowTitle: string;
  readonly flowHint: string;
  readonly flowSteps: string;
  readonly flowStep: string;
  readonly error: string;
  readonly errorMessage: string;
  readonly errorDetail: string;
  readonly empty: string;
  readonly cards: string;
  readonly card: string;
  readonly cardArticle: string;
  readonly cardHeader: string;
  readonly cardTitle: string;
  readonly cardBadges: string;
  readonly badge: string;
  readonly badgeTone: Readonly<Record<HarnessRunnerHealthState, string>>;
  readonly assignedBadge: string;
  readonly cardId: string;
  readonly description: string;
  readonly spec: string;
  readonly specRow: string;
  readonly specTerm: string;
  readonly specValue: string;
  readonly block: string;
  readonly blockTitle: string;
  readonly status: string;
  readonly statusRow: string;
  readonly statusTerm: string;
  readonly statusValue: string;
  readonly state: string;
  readonly stateTone: Readonly<Record<string, string>>;
  readonly timestamp: string;
  readonly reasons: string;
  readonly chips: string;
  readonly chip: string;
  readonly chipMissing: string;
  readonly code: string;
  readonly muted: string;
  readonly controls: string;
  readonly test: string;
  readonly testHead: string;
  readonly testTitle: string;
  readonly testHint: string;
  readonly testRows: string;
  readonly testRow: string;
  readonly testName: string;
  readonly testChecks: string;
  readonly testCheck: string;
  readonly testCheckLabel: string;
  readonly testCheckValue: string;
  readonly checkValueTone: Readonly<Record<string, string>>;
  readonly testPill: string;
  readonly pillTone: Readonly<Record<string, string>>;
}

const BADGE_BASE =
  'rounded-full border border-gray-200 px-2 py-px text-[length:calc(var(--dcf-font-size)*11/14)] font-[650] tracking-[0.04em] uppercase dark:border-gray-700';

/** @description Tailwind classes consumed by the runners page. @const harnessRunnersTheme @type {IHarnessRunnersTheme} */
export const harnessRunnersTheme = {
  root: 'dcf-harness-runners-page flex flex-col gap-4 p-4 text-gray-900 dark:text-white',
  header: 'flex flex-wrap items-start justify-between gap-3',
  heading: 'flex flex-col gap-1',
  title: 'm-0 text-xl leading-tight font-[650]',
  subtitle: 'm-0 max-w-[60ch] text-sm text-gray-500 dark:text-gray-400',
  actions: 'inline-flex flex-wrap items-center gap-2',
  count:
    'inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-primary-50 px-2 font-semibold tabular-nums text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-400',
  button:
    'min-h-9 cursor-pointer rounded-[0.625rem] border border-gray-200 bg-primary-50 px-3 font-[inherit] font-semibold text-primary-700 hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-primary-500/[0.12] dark:text-primary-400 dark:hover:bg-primary-500/20 dark:focus-visible:outline-primary-400',
  quietButton:
    'min-h-9 cursor-pointer rounded-[0.625rem] border border-transparent bg-transparent px-3 font-[inherit] font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-300 dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  flow: 'flex flex-col gap-2 rounded-[0.875rem] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-white/[0.03]',
  flowHead: 'flex flex-wrap items-baseline justify-between gap-2',
  flowTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] font-[650]',
  flowHint: 'text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  flowSteps: 'm-0 flex list-none flex-wrap items-center gap-1.5 p-0',
  flowStep:
    'rounded-full border border-gray-200 bg-gray-50 px-2.5 py-[3px] text-xs dark:border-gray-700 dark:bg-white/[0.04]',
  error:
    'flex flex-col gap-2 rounded-[0.875rem] border border-error-500 bg-error-50 p-3 dark:border-error-500/40 dark:bg-error-500/10',
  errorMessage: 'm-0 font-[650]',
  errorDetail: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] break-words text-gray-600 dark:text-gray-300',
  empty:
    'm-0 rounded-[0.875rem] border border-dashed border-gray-200 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300',
  cards: 'm-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3 p-0',
  card: 'block',
  cardArticle:
    'flex h-full flex-col gap-3 rounded-[0.875rem] border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-white/[0.03]',
  cardHeader: 'flex flex-wrap items-baseline justify-between gap-2',
  cardTitle: 'm-0 text-base font-[650]',
  cardBadges: 'inline-flex flex-wrap items-center gap-2',
  badge: BADGE_BASE,
  badgeTone: {
    healthy: 'border-success-300 bg-success-50 dark:border-success-500/40 dark:bg-success-500/10',
    degraded: 'border-warning-300 bg-warning-50 dark:border-warning-500/40 dark:bg-warning-500/10',
    unavailable: 'border-error-500 bg-error-50 dark:border-error-500/40 dark:bg-error-500/10',
  },
  assignedBadge: 'border-success-300 bg-success-50 dark:border-success-500/40 dark:bg-success-500/10',
  cardId: 'font-mono text-xs text-gray-500 dark:text-gray-400',
  description: 'm-0 text-sm text-gray-600 dark:text-gray-300',
  spec: 'm-0 flex flex-col gap-1',
  specRow: 'flex items-baseline justify-between gap-2 text-[length:calc(var(--dcf-font-size)*13/14)]',
  specTerm: 'text-gray-600 dark:text-gray-300',
  specValue: 'm-0 text-right font-semibold',
  block: 'flex flex-col gap-2',
  blockTitle:
    'm-0 text-xs font-semibold tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  status: 'm-0 flex flex-col gap-2',
  statusRow: 'flex flex-wrap items-baseline justify-between gap-3',
  statusTerm:
    'text-xs tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  statusValue: 'm-0 flex min-w-0 flex-col items-end gap-1 text-right',
  state: 'font-semibold',
  stateTone: {
    healthy: '',
    degraded: 'text-warning-700 dark:text-warning-400',
    unavailable: 'text-error-600 dark:text-error-400',
    missing: 'text-error-600 dark:text-error-400',
    unknown: 'text-error-600 dark:text-error-400',
    authenticated: '',
    'not-required': '',
    registered: '',
    'not-registered': '',
    assigned: '',
    'not-assigned': '',
  },
  timestamp: 'font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  reasons: 'm-0 list-none p-0 text-xs text-gray-600 dark:text-gray-300',
  chips: 'm-0 flex list-none flex-wrap gap-1 p-0',
  chip:
    'rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 font-mono text-xs dark:border-gray-700 dark:bg-white/[0.04]',
  chipMissing: 'border-dashed border-error-500 dark:border-error-400',
  code: 'font-mono text-[length:calc(var(--dcf-font-size)*13/14)] break-words',
  muted: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-500 dark:text-gray-400',
  controls: 'flex flex-wrap items-center gap-2 border-t border-gray-200 pt-2 dark:border-gray-700',
  test: 'flex flex-col gap-2 rounded-[0.875rem] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-white/[0.03]',
  testHead: 'flex flex-wrap items-baseline justify-between gap-2',
  testTitle: 'm-0 text-sm font-[650]',
  testHint: 'text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  testRows: 'm-0 flex list-none flex-col gap-2 p-0',
  testRow:
    'flex flex-wrap items-center gap-3 border-t border-gray-200 pt-2 first:border-t-0 first:pt-0 dark:border-gray-700',
  testName: 'min-w-28 font-semibold',
  testChecks: 'inline-flex flex-1 flex-wrap items-center gap-2',
  testCheck:
    'inline-flex items-center gap-1 rounded-full border border-gray-200 px-2 py-px text-[length:calc(var(--dcf-font-size)*11/14)] dark:border-gray-700',
  testCheckLabel: 'text-gray-600 dark:text-gray-300',
  testCheckValue: '',
  checkValueTone: {
    pass: 'text-success-700 dark:text-success-400',
    warn: 'text-warning-700 dark:text-warning-400',
    fail: 'text-error-600 dark:text-error-400',
    pending: '',
  },
  testPill:
    'rounded-full border border-gray-200 px-2 py-px text-[length:calc(var(--dcf-font-size)*11/14)] font-[650] dark:border-gray-700',
  pillTone: {
    pass: 'bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400',
    warn: 'bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400',
    fail: 'bg-error-600 text-white dark:bg-error-500 dark:text-white',
    pending: 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300',
  },
} as const satisfies IHarnessRunnersTheme;
