/**
 * @module harness-ui/integrations/theme
 * @description Tailwind class slots of the harness integrations page.
 * @summary Holds the class strings rendered by the integrations page. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string, and every colour comes from the library palette.
 */

/** Tone of a status or sync pill. */
export type HarnessIntegrationsPillTone = 'none' | 'run' | 'pause' | 'archive' | 'stop' | 'pull' | 'push' | 'skip';

/**
 * @description Tailwind class slots rendered by the integrations page.
 * @summary Colors come from the palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `warning-*`, `error-*`); there is no off-palette hex. `pillTone` maps each status
 * action or sync direction to its complete pill classes. Only the root keeps a stable
 * non-BEM `dcf-harness-integrations-page` hook.
 * @property {string} root - Page shell and its root hook.
 * @property {string} list - Provider sidebar column.
 * @property {string} listHead - Heading and search column.
 * @property {string} listTitle - Sidebar title.
 * @property {string} searchLabel - Visually hidden search label.
 * @property {string} searchInput - Search input surface classes.
 * @property {string} group - One provider group column.
 * @property {string} groupTitle - Group heading typography.
 * @property {string} item - Provider item button classes.
 * @property {string} itemActive - Selected provider item extra classes.
 * @property {string} logo - Provider logo tile.
 * @property {string} logoSmall - Small topbar logo size.
 * @property {string} itemText - Provider item text column.
 * @property {string} itemName - Provider item name.
 * @property {string} itemMeta - Provider item meta line.
 * @property {string} itemPill - Pill pushed to the item end.
 * @property {string} pill - Pill base shape and typography.
 * @property {string} pillOn - Connected/on pill tone.
 * @property {Readonly<Record<HarnessIntegrationsPillTone, string>>} pillTone - Pill tone per tone key.
 * @property {string} main - Detail pane column.
 * @property {string} topbar - Detail topbar row.
 * @property {string} name - Selected provider heading.
 * @property {string} spacer - Flexible spacer (hidden on narrow screens).
 * @property {string} chip - Topbar last-sync chip.
 * @property {string} button - Neutral library button surface and focus ring.
 * @property {string} buttonPrimary - Primary library button surface and focus ring.
 * @property {string} buttonSmall - Compact library button padding and type.
 * @property {string} content - Scrollable detail content column.
 * @property {string} bindings - Bindings panel column.
 * @property {string} bindingsHead - Bindings header row.
 * @property {string} bindingsTitle - Bindings title.
 * @property {string} bindingsSubtitle - Bindings subtitle.
 * @property {string} cols - Two-column card grid.
 * @property {string} card - One detail card surface.
 * @property {string} cardHead - Card header row.
 * @property {string} cardTitle - Card title.
 * @property {string} muted - Muted secondary text.
 * @property {string} health - Healthy connection label row.
 * @property {string} dot - Healthy state dot.
 * @property {string} cardBody - Card body column.
 * @property {string} field - One field column.
 * @property {string} label - Field label typography.
 * @property {string} input - Library input/select surface classes.
 * @property {string} mono - Monospace token typography.
 * @property {string} token - Masked token row.
 * @property {string} tokenMasked - Masked token value surface.
 * @property {string} help - Helper text typography.
 * @property {string} row - Inline field row.
 * @property {string} seg - Segmented control group.
 * @property {string} segItem - Segment button classes.
 * @property {string} segItemActive - Active segment button extra classes.
 * @property {string} rowline - Inline sync-rule row.
 * @property {string} rowlineText - Sync-rule text column.
 * @property {string} rowlineLabel - Sync-rule label.
 * @property {string} rowlineDesc - Sync-rule description.
 * @property {string} switch - Switch host classes.
 * @property {string} table - Mapping table typography.
 * @property {string} tableHeadCell - Mapping table header cell.
 * @property {string} tableCell - Mapping table body cell.
 * @property {string} inlineInput - Inline read-only field token.
 * @property {string} sync - Recent sync list reset.
 * @property {string} syncRow - One recent sync row.
 * @property {string} syncMessage - Recent sync message text.
 * @property {string} syncWhen - Recent sync timestamp text.
 * @interface IHarnessIntegrationsTheme
 * @memberOf module:harness-ui/integrations/theme
 */
export interface IHarnessIntegrationsTheme {
  readonly root: string;
  readonly list: string;
  readonly listHead: string;
  readonly listTitle: string;
  readonly searchLabel: string;
  readonly searchInput: string;
  readonly group: string;
  readonly groupTitle: string;
  readonly item: string;
  readonly itemActive: string;
  readonly logo: string;
  readonly logoSmall: string;
  readonly itemText: string;
  readonly itemName: string;
  readonly itemMeta: string;
  readonly itemPill: string;
  readonly pill: string;
  readonly pillOn: string;
  readonly pillTone: Readonly<Record<HarnessIntegrationsPillTone, string>>;
  readonly main: string;
  readonly topbar: string;
  readonly name: string;
  readonly spacer: string;
  readonly chip: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly buttonSmall: string;
  readonly content: string;
  readonly bindings: string;
  readonly bindingsHead: string;
  readonly bindingsTitle: string;
  readonly bindingsSubtitle: string;
  readonly cols: string;
  readonly card: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly muted: string;
  readonly health: string;
  readonly dot: string;
  readonly cardBody: string;
  readonly field: string;
  readonly label: string;
  readonly input: string;
  readonly mono: string;
  readonly token: string;
  readonly tokenMasked: string;
  readonly help: string;
  readonly row: string;
  readonly seg: string;
  readonly segItem: string;
  readonly segItemActive: string;
  readonly rowline: string;
  readonly rowlineText: string;
  readonly rowlineLabel: string;
  readonly rowlineDesc: string;
  readonly switch: string;
  readonly table: string;
  readonly tableHeadCell: string;
  readonly tableCell: string;
  readonly inlineInput: string;
  readonly sync: string;
  readonly syncRow: string;
  readonly syncMessage: string;
  readonly syncWhen: string;
}

/** @description Tailwind classes consumed by the integrations page. @const harnessIntegrationsTheme @type {IHarnessIntegrationsTheme} */
export const harnessIntegrationsTheme = {
  root: 'dcf-harness-integrations-page flex h-full min-h-0 bg-white text-gray-900 max-[768px]:flex-col dark:bg-gray-900 dark:text-white',
  list:
    'flex w-[272px] flex-none flex-col overflow-y-auto border-e border-gray-200 bg-white max-[768px]:max-h-[220px] max-[768px]:w-full max-[768px]:border-e-0 max-[768px]:border-b dark:border-gray-700 dark:bg-gray-900',
  listHead: 'flex flex-col gap-2 px-3.5 pt-3.5 pb-2.5',
  listTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*15/14)] font-bold',
  searchLabel: 'sr-only',
  searchInput: 'min-h-8 w-full rounded-[0.5625rem] border border-gray-300 bg-white px-2.5 py-1 font-[inherit] text-xs text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  group: 'px-2 py-1.5',
  groupTitle:
    'px-1.5 pt-1.5 pb-1 text-[length:calc(var(--dcf-font-size)*10.5/14)] font-bold tracking-[0.08em] text-gray-500 uppercase dark:text-gray-400',
  item:
    'flex w-full cursor-pointer items-center gap-2.5 rounded-[0.5625rem] border border-transparent bg-transparent px-2.5 py-[9px] text-left font-[inherit] text-inherit focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  itemActive: 'bg-primary-50 dark:bg-primary-500/[0.12]',
  logo: 'grid h-[30px] w-[30px] flex-none place-items-center rounded-lg bg-primary-500 text-xs font-extrabold text-white dark:bg-primary-500',
  logoSmall: 'h-6 w-6 text-[length:calc(var(--dcf-font-size)*11/14)]',
  itemText: 'flex min-w-0 flex-1 flex-col gap-px',
  itemName: 'overflow-hidden text-[length:calc(var(--dcf-font-size)*12.5/14)] font-[650] text-ellipsis whitespace-nowrap',
  itemMeta: 'overflow-hidden text-[length:calc(var(--dcf-font-size)*10.5/14)] text-ellipsis whitespace-nowrap text-gray-500 dark:text-gray-400',
  itemPill: 'ms-auto',
  pill:
    'inline-flex h-5 items-center gap-1 rounded-full border border-gray-200 bg-gray-100 px-2 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold whitespace-nowrap text-gray-600 dark:border-gray-700 dark:bg-white/[0.06] dark:text-gray-300',
  pillOn: 'border-success-300 bg-success-50 text-success-700 dark:border-success-500/40 dark:bg-success-500/10 dark:text-success-400',
  pillTone: {
    none: 'text-gray-600 dark:text-gray-300',
    run: 'bg-primary-50 text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-400',
    pause: 'bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400',
    archive: 'bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400',
    stop: 'bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400',
    pull: 'bg-primary-50 text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-400',
    push: 'bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400',
    skip: 'text-gray-600 dark:text-gray-300',
  },
  main: 'flex min-w-0 flex-1 flex-col overflow-hidden overflow-x-auto bg-gray-50 dark:bg-white/[0.02]',
  topbar:
    'flex flex-none flex-wrap items-center gap-2.5 border-b border-gray-200 bg-white px-4 py-2.5 dark:border-gray-700 dark:bg-gray-900',
  name: 'm-0 text-[length:calc(var(--dcf-font-size)*15/14)] font-bold',
  spacer: 'flex-1 max-[600px]:hidden',
  chip:
    'inline-flex h-[26px] items-center rounded-[7px] border border-gray-200 px-2.5 text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-600 dark:border-gray-700 dark:text-gray-300',
  button:
    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 font-[inherit] text-xs font-semibold text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  buttonPrimary:
    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary-500 bg-primary-500 px-3 font-[inherit] text-xs font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-primary-400 dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400',
  buttonSmall: 'min-h-6 px-2 text-[length:calc(var(--dcf-font-size)*11/14)]',
  content: 'flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4',
  bindings: 'flex flex-col gap-3',
  bindingsHead: 'flex flex-wrap items-start justify-between gap-2.5',
  bindingsTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] font-bold',
  bindingsSubtitle: 'mt-0.5 mb-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  cols: 'grid grid-cols-2 gap-3.5 max-[900px]:grid-cols-1',
  card: 'overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]',
  cardHead: 'flex items-center gap-2 border-b border-gray-200 px-3 py-2.5 dark:border-gray-700',
  cardTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*12.5/14)] font-bold',
  muted: 'ms-auto text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  health: 'ms-auto inline-flex items-center gap-1.5 text-[length:calc(var(--dcf-font-size)*11.5/14)] text-success-700 dark:text-success-400',
  dot: 'h-[7px] w-[7px] rounded-full bg-success-500 dark:bg-success-400',
  cardBody: 'flex flex-col gap-2.5 p-3',
  field: 'flex flex-col gap-1.5',
  label:
    'text-[length:calc(var(--dcf-font-size)*10.5/14)] font-bold tracking-[0.06em] text-gray-500 uppercase dark:text-gray-400',
  input:
    'min-h-8 w-full rounded-lg border border-gray-300 bg-white px-2.5 font-[inherit] text-xs text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  mono: 'font-mono',
  token: 'flex items-center gap-2',
  tokenMasked:
    'flex min-h-8 flex-1 items-center rounded-lg border border-gray-300 bg-white px-2.5 font-mono text-xs text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white',
  help: 'm-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  row: 'flex flex-wrap items-center gap-2',
  seg: 'inline-flex gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-white/[0.06]',
  segItem:
    'inline-flex h-[26px] cursor-pointer items-center rounded-md bg-transparent px-2.5 font-[inherit] text-[length:calc(var(--dcf-font-size)*11.5/14)] font-semibold text-gray-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-gray-300 dark:focus-visible:outline-primary-400',
  segItemActive: 'bg-white text-gray-900 dark:bg-gray-900 dark:text-white',
  rowline: 'flex items-center gap-2.5 py-1.5',
  rowlineText: 'flex min-w-0 flex-1 flex-col gap-px',
  rowlineLabel: 'text-xs font-semibold',
  rowlineDesc: 'text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400',
  switch: '',
  table: 'w-full border-collapse text-xs',
  tableHeadCell:
    'border-b border-gray-200 px-2.5 py-2 text-start text-[length:calc(var(--dcf-font-size)*10.5/14)] tracking-[0.05em] text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400',
  tableCell:
    'border-b border-gray-200 px-2.5 py-[7px] align-middle last:border-b-0 dark:border-gray-700',
  inlineInput:
    'inline-flex h-[26px] items-center rounded-lg border border-gray-300 bg-white px-2.5 font-mono text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white',
  sync: 'm-0 flex list-none flex-col gap-2 px-3 py-2.5',
  syncRow: 'flex items-center gap-2.5 text-xs',
  syncMessage: 'min-w-0 flex-1',
  syncWhen: 'font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
} as const satisfies IHarnessIntegrationsTheme;
