/**
 * @module harness-ui/chat/session-activities/theme
 * @description Tailwind class slots of the harness session activities group.
 * @summary Holds the class strings rendered by
 * {@link HarnessSessionActivitiesComponent}. Every slot is a plain Tailwind class
 * string; a class that changes between palettes carries its `dark:` counterpart
 * in the same string. The `dot` slot is keyed by every
 * `SessionActivityItemStatus`, so each status paints its own indicator.
 */
import type { SessionActivityItemStatus } from '@decaf-ts/ui-decorators/plugin';

/**
 * @description Tailwind class slots rendered by the session activities group.
 * @property {string} root - Group surface, border, padding and vertical rhythm.
 * @property {string} header - Collapsible header row.
 * @property {string} toggle - Native toggle button, typography and focus ring.
 * @property {string} chevron - Rotation glyph of the toggle.
 * @property {string} total - Live total badge inside the toggle.
 * @property {string} sections - Expanded body holding every section.
 * @property {string} section - One contributor section.
 * @property {string} sectionHeader - Section heading row.
 * @property {string} sectionTitle - Section heading typography.
 * @property {string} count - Live per-section count badge.
 * @property {string} items - Item list reset.
 * @property {string} item - One activity item row.
 * @property {Readonly<Record<SessionActivityItemStatus, string>>} dot - Status indicator per item status.
 * @property {string} text - Item text column.
 * @property {string} itemText - Primary item text with ellipsis.
 * @property {string} itemDetail - Secondary item detail with ellipsis.
 * @property {string} time - Trailing literal time label.
 * @property {string} status - Trailing status label.
 * @interface IHarnessSessionActivitiesTheme
 * @memberOf module:harness-ui/chat/session-activities/theme
 */
export interface IHarnessSessionActivitiesTheme {
  readonly root: string;
  readonly header: string;
  readonly toggle: string;
  readonly chevron: string;
  readonly total: string;
  readonly sections: string;
  readonly section: string;
  readonly sectionHeader: string;
  readonly sectionTitle: string;
  readonly count: string;
  readonly items: string;
  readonly item: string;
  readonly dot: Readonly<Record<SessionActivityItemStatus, string>>;
  readonly text: string;
  readonly itemText: string;
  readonly itemDetail: string;
  readonly time: string;
  readonly status: string;
}

/** @description Tailwind classes consumed by the session activities template. @const harnessSessionActivitiesTheme @type {IHarnessSessionActivitiesTheme} */
export const harnessSessionActivitiesTheme = {
  root: 'dcf-harness-session-activities flex flex-col gap-1.5 rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-2 pt-1.5 pb-2',
  header: 'flex items-center',
  toggle:
    'flex min-h-6 w-full cursor-pointer items-center gap-1.5 rounded border-0 bg-transparent px-0 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-bold tracking-[0.03em] text-[var(--dcf-harness-fg-muted)] uppercase hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  chevron: 'w-[10px] text-[length:calc(var(--dcf-font-size)*9/14)] leading-none',
  total:
    'ml-auto rounded-full bg-[var(--dcf-harness-bg-2)] px-[7px] text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg-muted)]',
  sections: 'flex flex-col gap-2',
  section: 'flex flex-col gap-1',
  sectionHeader: 'flex items-center gap-1.5',
  sectionTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*11/14)] font-[650] text-[var(--dcf-harness-fg)]',
  count:
    'rounded-full bg-[var(--dcf-harness-bg-2)] px-1.5 text-[length:calc(var(--dcf-font-size)*9.5/14)] tabular-nums text-[var(--dcf-harness-fg-muted)]',
  items: 'm-0 flex list-none flex-col gap-0.5 p-0',
  item: 'flex items-baseline gap-1.5 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg)]',
  dot: {
    attention: 'h-1.5 w-1.5 flex-none rounded-full bg-[var(--dcf-harness-color-warning)]',
    running: 'h-1.5 w-1.5 flex-none rounded-full bg-[var(--dcf-harness-color-primary)]',
    waiting: 'h-1.5 w-1.5 flex-none rounded-full bg-[var(--dcf-harness-fg-muted)]',
    done: 'h-1.5 w-1.5 flex-none rounded-full bg-[var(--dcf-harness-color-success)]',
    failed: 'h-1.5 w-1.5 flex-none rounded-full bg-[var(--dcf-harness-color-danger)]',
    canceled: 'h-1.5 w-1.5 flex-none rounded-full bg-[var(--dcf-harness-fg-muted)]',
    inactive: 'h-1.5 w-1.5 flex-none rounded-full bg-[var(--dcf-harness-fg-muted)]',
  },
  text: 'flex min-w-0 flex-col',
  itemText: 'truncate',
  itemDetail: 'truncate text-[length:calc(var(--dcf-font-size)*9.5/14)] text-[var(--dcf-harness-fg-muted)]',
  time: 'text-[length:calc(var(--dcf-font-size)*9.5/14)] tabular-nums text-[var(--dcf-harness-fg-muted)]',
  status:
    'ml-auto whitespace-nowrap text-[length:calc(var(--dcf-font-size)*9.5/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IHarnessSessionActivitiesTheme;
