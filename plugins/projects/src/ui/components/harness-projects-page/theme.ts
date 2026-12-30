/**
 * @module harness-ui/projects/harness-projects-page/theme
 * @description Tailwind class slots of the harness projects page.
 * @summary Holds the constants, interfaces and types that belong only to
 * {@link HarnessProjectsPage}. Every slot is a plain Tailwind class string; a class that changes
 * between palettes carries its `dark:` counterpart in the same string. Colours come from the
 * harness tokens (`--dcf-harness-fg`, `--dcf-harness-fg-muted`, `--dcf-harness-color-border`,
 * `--dcf-harness-color-brand-primary`) and the library palette. The summary, tile and table slots
 * copy the class strings of `harnessUsageAttributionTheme`, so the numbers of both pages read the
 * same. `healthDot` and `markTones` paint the health dot and the project identity mark.
 */

/**
 * @description Health tone of a project, as the overview reports it
 * @summary Keys `healthDot`; `healthTone` in the component returns it.
 * @typedef {('healthy' | 'attention' | 'paused' | 'archived')} ProjectHealthTone
 */
export type ProjectHealthTone = 'healthy' | 'attention' | 'paused' | 'archived';

/**
 * @description Tailwind class slots rendered by the harness projects page.
 * @summary Colours come from the harness tokens and the palette; muted text is
 * `text-[var(--dcf-harness-fg-muted)]` and borders are `border-[var(--dcf-harness-color-border)]`,
 * both of which flip with the palette. Text sizes are the `text-xs` and `text-sm` steps.
 * @interface IHarnessProjectsPageTheme
 * @memberOf module:harness-ui/projects/harness-projects-page/theme
 */
export interface IHarnessProjectsPageTheme {
  readonly root: string;
  readonly header: string;
  readonly headerStart: string;
  readonly headerEnd: string;
  readonly projectField: string;
  readonly group: string;
  readonly navTrail: string;
  readonly moreRow: string;
  readonly emptyActions: string;
  readonly searchBlock: string;
  readonly nameTruncate: string;
  readonly archiveToggle: string;
  readonly mono: string;
  readonly activityProject: string;
  readonly activityBudget: string;
  readonly srOnly: string;
  readonly title: string;
  readonly inspectorSub: string;
  readonly layout: string;
  readonly sidebar: string;
  readonly navSection: string;
  readonly nav: string;
  readonly navItem: string;
  readonly navItemActive: string;
  readonly sidebarFoot: string;
  readonly main: string;
  readonly summary: string;
  readonly cardBody: string;
  readonly metricLabel: string;
  readonly metricValue: string;
  readonly statSub: string;
  readonly list: string;
  readonly card: string;
  readonly cardActive: string;
  readonly cardHit: string;
  readonly cardNew: string;
  readonly projHead: string;
  readonly mark: string;
  readonly projIdentity: string;
  readonly itemName: string;
  readonly projRepo: string;
  readonly kpis: string;
  readonly mini: string;
  readonly miniValue: string;
  readonly miniLabel: string;
  readonly rowline: string;
  readonly rowlineLabel: string;
  readonly rowlineDesc: string;
  readonly health: string;
  readonly healthDot: Readonly<Record<ProjectHealthTone, string>>;
  readonly dot: string;
  readonly markTones: readonly string[];
  readonly cardTitle: string;
  readonly activityHead: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly tableHead: string;
  readonly tableCell: string;
  readonly numeric: string;
  readonly inspector: string;
  readonly inspectorHead: string;
  readonly inspectorBody: string;
  readonly chipRow: string;
  readonly fieldBlock: string;
  readonly fieldLabel: string;
  readonly member: string;
  readonly avatar: string;
  readonly memberName: string;
  readonly memberRole: string;
  readonly muted: string;
  readonly modalBody: string;
  readonly field: string;
  readonly fieldError: string;
  readonly folderList: string;
  readonly folderRow: string;
  readonly bulkActions: string;
  readonly selectControl: string;
}

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]";

/**
 * @description Tailwind classes consumed by the harness projects page template.
 * @summary `as const satisfies` keeps every class string literal while the compiler forces the
 * `healthDot` record to cover every {@link ProjectHealthTone}.
 * @const harnessProjectsPageTheme
 * @type {IHarnessProjectsPageTheme}
 * @memberOf module:harness-ui/projects/harness-projects-page/theme
 */
export const harnessProjectsPageTheme = {
  root:
    'dcf-harness-projects-page flex flex-col gap-3 bg-gray-50 p-3 text-sm text-[var(--dcf-harness-fg)] max-[640px]:p-2 dark:bg-gray-950',
  header: 'flex flex-wrap items-center justify-between gap-2',
  headerStart: 'flex flex-wrap items-center gap-2',
  headerEnd: 'flex flex-wrap items-center gap-2',
  projectField: 'flex items-center gap-2',
  group: 'flex flex-wrap items-center gap-1',
  navTrail: 'ms-auto text-xs text-[var(--dcf-harness-fg-muted)]',
  moreRow: 'flex justify-end',
  emptyActions: 'flex justify-center',
  searchBlock: 'flex flex-col px-1',
  nameTruncate: 'truncate',
  archiveToggle: 'px-1 pt-1',
  mono: 'font-mono tabular-nums',
  activityProject: 'inline-flex items-center gap-1.5',
  activityBudget: 'inline-flex items-center gap-2',
  srOnly: 'sr-only',
  title: 'm-0 text-xl font-semibold',
  inspectorSub: 'm-0 text-xs text-[var(--dcf-harness-fg-muted)]',
  layout:
    'grid min-h-0 grid-cols-[minmax(180px,220px)_minmax(0,1fr)_minmax(220px,280px)] items-start gap-3 max-[1280px]:grid-cols-[minmax(160px,200px)_minmax(0,1fr)] max-[1024px]:grid-cols-1',
  sidebar:
    'flex flex-col gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-white p-2 max-[1024px]:flex-row max-[1024px]:flex-wrap max-[1024px]:items-center dark:bg-white/[0.03]',
  navSection:
    'px-1.5 pt-2 pb-0.5 text-xs font-bold tracking-[0.06em] text-[var(--dcf-harness-fg-muted)] uppercase',
  nav: 'm-0 flex list-none flex-col gap-px p-0',
  navItem: `flex w-full cursor-pointer items-center gap-2 rounded-md border-none bg-transparent px-2 py-1.5 text-start text-xs text-[var(--dcf-harness-fg)] hover:bg-gray-50 dark:hover:bg-white/[0.06] ${FOCUS}`,
  navItemActive: `flex w-full cursor-pointer items-center gap-2 rounded-md border-none bg-primary-50 px-2 py-1.5 text-start text-xs font-semibold text-primary-600 hover:bg-primary-50 dark:bg-primary-500/[0.12] dark:text-primary-400 dark:hover:bg-primary-500/[0.12] ${FOCUS}`,
  sidebarFoot:
    'mt-auto px-1.5 pt-2 pb-0.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  main: 'flex min-w-0 flex-col gap-3',
  summary:
    'grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-x-6 gap-y-5',
  cardBody: 'flex min-w-0 flex-col gap-3 px-6 py-4',
  metricLabel:
    'm-0 text-xs font-medium text-[var(--dcf-harness-fg-muted)]',
  metricValue: 'm-0 mt-1 text-xl font-bold tabular-nums',
  statSub: 'm-0 mt-0.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  list: 'm-0 grid list-none grid-cols-3 gap-3 p-0 max-[1024px]:grid-cols-2 max-[640px]:grid-cols-1',
  card: 'relative flex min-w-0 cursor-pointer flex-col gap-2 rounded-md border border-[var(--dcf-harness-color-border)] bg-white p-3 dark:bg-white/[0.03]',
  cardActive:
    'relative flex min-w-0 cursor-pointer flex-col gap-2 rounded-md border border-primary-500 bg-white p-3 ring-2 ring-primary-500/25 dark:border-primary-400 dark:bg-white/[0.03] dark:ring-primary-400/25',
  cardHit: `absolute inset-0 cursor-pointer rounded-[inherit] border-0 bg-transparent p-0 ${FOCUS}`,
  cardNew:
    'relative flex min-w-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-[var(--dcf-harness-color-border)] bg-white p-3 text-center dark:bg-white/[0.03]',
  projHead: 'flex items-center gap-2',
  mark: 'grid size-8 flex-none place-items-center rounded-md text-xs font-extrabold text-white dark:text-white',
  projIdentity: 'flex min-w-0 flex-col gap-px',
  itemName: 'font-semibold',
  projRepo: 'truncate font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  kpis: 'grid grid-cols-3 gap-1.5',
  mini: 'flex flex-col gap-px rounded-md bg-gray-50 px-2 py-1.5 dark:bg-white/[0.06]',
  miniValue: 'text-sm font-bold tabular-nums',
  miniLabel:
    'text-xs tracking-[0.04em] text-[var(--dcf-harness-fg-muted)] uppercase',
  rowline:
    'flex items-center justify-between gap-2 border-t border-[var(--dcf-harness-color-border)] py-2 text-xs',
  rowlineLabel: 'font-semibold',
  rowlineDesc: 'text-xs text-[var(--dcf-harness-fg-muted)]',
  health: 'flex items-center gap-1.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  healthDot: {
    healthy: 'h-2 w-2 flex-none rounded-full bg-success-500 dark:bg-success-400',
    attention: 'h-2 w-2 flex-none rounded-full bg-warning-500 dark:bg-warning-400',
    paused: 'h-2 w-2 flex-none rounded-full bg-warning-500 dark:bg-warning-400',
    archived: 'h-2 w-2 flex-none rounded-full bg-gray-400 dark:bg-gray-500',
  },
  dot: 'inline-block h-2 w-2 flex-none rounded-full',
  markTones: [
    'bg-primary-600 dark:bg-primary-500',
    'bg-success-600 dark:bg-success-700',
    'bg-warning-600',
    'bg-error-600',
    'bg-gray-600 dark:bg-gray-500',
  ],
  cardTitle: 'm-0 text-sm font-bold',
  activityHead: 'flex flex-wrap items-center justify-between gap-2',
  tableWrap: `overflow-x-auto focus-visible:outline-offset-2 ${FOCUS}`,
  table: 'w-full border-collapse text-xs whitespace-nowrap',
  tableHead:
    'border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-left font-semibold text-[var(--dcf-harness-fg-muted)]',
  tableCell:
    'border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-left',
  numeric: 'text-right! tabular-nums',
  inspector:
    'flex flex-col gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-white p-2 max-[1280px]:col-span-full dark:bg-white/[0.03]',
  inspectorHead: 'flex flex-col gap-0.5 px-1 pt-1 pb-1.5',
  inspectorBody: 'flex flex-col gap-2.5 p-1',
  chipRow: 'flex flex-wrap gap-1.5',
  fieldBlock: 'flex flex-col gap-1.5',
  fieldLabel:
    'text-xs font-bold tracking-[0.06em] text-[var(--dcf-harness-fg-muted)] uppercase',
  member: 'flex items-center gap-2 text-xs',
  avatar:
    'grid size-5 flex-none place-items-center rounded-full text-xs font-bold text-white dark:text-white',
  memberName: 'font-medium',
  memberRole: 'ms-auto text-xs text-[var(--dcf-harness-fg-muted)]',
  muted: 'm-0 text-xs leading-[1.4] text-[var(--dcf-harness-fg-muted)]',
  modalBody: 'flex flex-col gap-3',
  field: 'flex flex-col gap-1 text-sm',
  fieldError: 'm-0 text-xs text-error-600 dark:text-error-400',
  folderList: 'm-0 flex list-none flex-col gap-1 p-0',
  folderRow:
    'flex items-center justify-between gap-2 rounded-md border border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs',
  bulkActions: 'inline-flex',
  selectControl: 'relative z-10',
} as const satisfies IHarnessProjectsPageTheme;
