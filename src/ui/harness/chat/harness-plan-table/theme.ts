/**
 * @module harness-ui/chat/harness-plan-table/theme
 * @description Tailwind class slots of the harness plan table.
 * @summary Holds the class strings rendered by
 * {@link HarnessPlanTableComponent}. Every slot is a plain Tailwind class string; a
 * class that changes between palettes carries its `dark:` counterpart in the same
 * string, and every colour comes from the library palette.
 */
import type { HarnessPlanStepStatus } from './harness-plan-table.component';

/**
 * @description Tailwind class slots rendered by the plan table.
 * @summary Colors come from the palette (`gray-*`, `white`, `primary-*`, `success-*`);
 * there is no off-palette hex. `stateTone` is keyed by every step status so each pill
 * paints its own tone, and `row`/`cell` carry the shared table-row chrome.
 * @property {string} root - Card surface, border and clipping (includes the stable
 * non-BEM `dcf-harness-plan-table` root hook).
 * @property {string} header - Table header row.
 * @property {string} icon - Decorative plan glyph.
 * @property {string} title - Header title.
 * @property {string} count - Step count badge.
 * @property {string} table - Semantic table surface and typography.
 * @property {string} columnHeader - Shared `th` chrome.
 * @property {string} columnNumber - Number column width.
 * @property {string} columnState - State column width.
 * @property {string} number - Number cell width, muted font and tabular figures.
 * @property {string} label - Step label cell typography.
 * @property {string} state - State pill base (padding, radius, typography).
 * @property {Readonly<Record<HarnessPlanStepStatus, string>>} stateTone - Pill text tone per step status.
 * @property {string} row - Shared body row border, removed on the last row.
 * @property {string} cell - Shared body cell spacing and alignment.
 * @property {string} empty - Empty state.
 * @interface IHarnessPlanTableTheme
 * @memberOf module:harness-ui/chat/harness-plan-table/theme
 */
export interface IHarnessPlanTableTheme {
  readonly root: string;
  readonly header: string;
  readonly icon: string;
  readonly title: string;
  readonly count: string;
  readonly table: string;
  readonly columnHeader: string;
  readonly columnNumber: string;
  readonly columnState: string;
  readonly number: string;
  readonly label: string;
  readonly state: string;
  readonly stateTone: Readonly<Record<HarnessPlanStepStatus, string>>;
  readonly row: string;
  readonly cell: string;
  readonly empty: string;
}

/**
 * @description Theme of the plan table.
 * @summary `as const satisfies` keeps the class strings literal while the compiler
 * enforces that every slot of {@link IHarnessPlanTableTheme} and every
 * {@link HarnessPlanStepStatus} key of `stateTone` is covered. Only the root slot
 * carries a stable non-BEM `dcf-harness-plan-table` hook; every other slot is plain
 * Tailwind utilities.
 * @const harnessPlanTableTheme
 * @type {IHarnessPlanTableTheme}
 * @memberOf module:harness-ui/chat/harness-plan-table/theme
 */
export const harnessPlanTableTheme = {
  root: 'dcf-harness-plan-table w-full overflow-hidden rounded-[10px] border border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white',
  header:
    'flex items-center gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-white/[0.04]',
  icon: 'text-xs text-primary-500 dark:text-primary-400',
  title: 'm-0 text-[11.5px] font-[650] tracking-[0.02em]',
  count:
    'rounded-full bg-gray-100 px-[7px] text-[10.5px] font-[650] tabular-nums text-gray-500 dark:bg-white/10 dark:text-gray-400',
  table: 'w-full border-collapse text-[11.5px]',
  columnHeader:
    'border-b border-gray-200 px-2.5 py-[5px] text-left text-[9.5px] font-bold tracking-[0.03em] text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400',
  columnNumber: 'w-[2.2rem]',
  columnState: 'w-28',
  number: 'w-[2.2rem] font-mono tabular-nums text-gray-500 dark:text-gray-400',
  label: 'font-[550] leading-[1.4]',
  state:
    'inline-block rounded-[5px] bg-gray-100 px-[7px] text-[9.5px] font-[650] tracking-[0.02em] uppercase whitespace-nowrap dark:bg-white/10',
  stateTone: {
    pending: 'text-gray-500 dark:text-gray-400',
    in_progress: 'text-primary-600 dark:text-primary-400',
    completed: 'text-success-600 dark:text-success-400',
  },
  row: 'border-b border-gray-200 last:border-b-0 dark:border-gray-700',
  cell: 'px-2.5 py-1.5 align-top',
  empty:
    'm-0 px-3 py-2.5 text-center text-[11.5px] text-gray-500 dark:text-gray-400',
} as const satisfies IHarnessPlanTableTheme;
