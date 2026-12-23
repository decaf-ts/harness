/**
 * @module harness-chat/ui/components/plan-table/theme
 * @description Tailwind class slots of the plan table.
 */
import type { ChatPlanStepStatus } from './plan-table.model';

/**
 * Class slots of the plan table. It is drawn inside the card of the tool row, so it has no surface, border or
 * radius of its own and keeps the `px-4` of the other card bodies.
 */
export interface IChatPlanTableTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly count: string;
  readonly table: string;
  readonly columnHeader: string;
  readonly columnNumber: string;
  readonly columnState: string;
  readonly number: string;
  readonly label: string;
  readonly state: string;
  /** Weight and colour of the state label. No fill and no muted colour: neither reaches 4.5:1 in every theme preset. */
  readonly stateTone: Readonly<Record<ChatPlanStepStatus, string>>;
  readonly row: string;
  readonly cell: string;
  readonly empty: string;
}

/** Theme of the plan table; every colour and radius is a harness token. */
export const chatPlanTableTheme = {
  root: 'dcf-harness-chat-plan-table min-w-0 pb-2 text-sm text-[var(--dcf-harness-fg)]',
  header: 'flex items-center gap-2 px-4 pt-3 pb-2',
  title: 'min-w-0 font-medium',
  count: 'shrink-0 rounded-lg bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 text-xs tabular-nums text-[var(--dcf-harness-fg)]',
  table: 'w-full border-collapse',
  columnHeader:
    'border-b border-[var(--dcf-harness-color-border)] px-2 py-1 text-left text-xs font-medium text-[var(--dcf-harness-fg-muted)] first:pl-4 last:pr-4',
  columnNumber: 'w-10',
  columnState: 'w-28',
  number: 'tabular-nums text-[var(--dcf-harness-fg-muted)]',
  label: 'wrap-anywhere',
  state: 'text-xs whitespace-nowrap',
  stateTone: {
    pending: 'text-[var(--dcf-harness-fg)]',
    in_progress: 'font-semibold text-[var(--dcf-harness-fg)]',
    completed: 'text-[var(--dcf-harness-color-text-success)]',
  },
  row: 'border-b border-[var(--dcf-harness-color-border)] last:border-b-0',
  cell: 'px-2 py-1.5 align-top first:pl-4 last:pr-4',
  empty: 'm-0 px-4 pb-1 text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IChatPlanTableTheme;
