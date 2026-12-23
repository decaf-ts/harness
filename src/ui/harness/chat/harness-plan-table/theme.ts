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
  root: 'dcf-harness-plan-table w-full overflow-hidden rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  header:
    'flex items-center gap-2 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2',
  icon: 'text-xs text-[var(--dcf-harness-fg)]',
  title: 'm-0 text-[length:calc(var(--dcf-font-size)*11.5/14)] font-[650] tracking-[0.02em]',
  count:
    'rounded-full bg-[var(--dcf-harness-bg-2)] px-[7px] text-[length:calc(var(--dcf-font-size)*10.5/14)] font-[650] tabular-nums text-[var(--dcf-harness-fg-muted)]',
  table: 'w-full border-collapse text-[length:calc(var(--dcf-font-size)*11.5/14)]',
  columnHeader:
    'border-b border-[var(--dcf-harness-color-border)] px-2.5 py-[5px] text-left text-[length:calc(var(--dcf-font-size)*9.5/14)] font-bold tracking-[0.03em] text-[var(--dcf-harness-fg-muted)] uppercase',
  columnNumber: 'w-[2.2rem]',
  columnState: 'w-28',
  number: 'w-[2.2rem] font-mono tabular-nums text-[var(--dcf-harness-fg-muted)]',
  label: 'font-[550] leading-[1.4]',
  state:
    'inline-block rounded-[5px] bg-[var(--dcf-harness-bg-2)] px-[7px] text-[length:calc(var(--dcf-font-size)*9.5/14)] font-[650] tracking-[0.02em] uppercase whitespace-nowrap',
  stateTone: {
    pending: 'text-[var(--dcf-harness-fg-muted)]',
    in_progress: 'text-[var(--dcf-harness-fg)]',
    completed: 'text-[var(--dcf-harness-color-text-success)]',
  },
  row: 'border-b border-[var(--dcf-harness-color-border)] last:border-b-0',
  cell: 'px-2.5 py-1.5 align-top',
  empty:
    'm-0 px-3 py-2.5 text-center text-[length:calc(var(--dcf-font-size)*11.5/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IHarnessPlanTableTheme;
