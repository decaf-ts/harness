/**
 * @module harness-ui/providers/theme
 * @description Tailwind class slots of the harness providers page and its provider manager folder sibling.
 * @summary Holds the class strings rendered by the providers page. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string, and every colour comes from the library palette.
 */
import type { HarnessProviderBudgetState } from '../ai/types';

/** Configuration status of a model-provider card. */
export type HarnessProviderHealthState = 'connected' | 'unavailable' | 'catalog';

/**
 * @description Tailwind class slots rendered by the harness providers page.
 * @summary Colors come from the palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `warning-*`, `error-*`); there is no off-palette hex. `budgetTone` and `badgeTone` are
 * keyed by the rendered state so each state paints its own tone. Only the root keeps a
 * stable non-BEM `dcf-harness-providers-page` hook.
 * @property {string} root - Page column and its root hook.
 * @property {string} header - Page header row.
 * @property {string} heading - Title/subtitle column.
 * @property {string} title - Page title.
 * @property {string} subtitle - Page subtitle.
 * @property {string} actions - Header actions row.
 * @property {string} count - Provider count badge.
 * @property {string} scope - Budget scope pill.
 * @property {string} budget - Budget chip base.
 * @property {Readonly<Record<HarnessProviderBudgetState, string>>} budgetTone - Budget chip tone per state.
 * @property {string} button - Neutral library button surface and focus ring.
 * @property {string} importButton - Import button extra alignment.
 * @property {string} addButton - Add button stretching across the routing panel.
 * @property {string} empty - Empty state notice.
 * @property {string} body - Two-column body grid.
 * @property {string} main - Main column stack.
 * @property {string} cards - Provider cards grid.
 * @property {string} card - One provider card list item.
 * @property {string} cardArticle - One provider card surface.
 * @property {string} cardHeader - Card header row.
 * @property {string} cardTitle - Card title.
 * @property {string} cardBadges - Card badge row.
 * @property {string} badge - Health badge base.
 * @property {Readonly<Record<HarnessProviderHealthState, string>>} badgeTone - Health badge tone per state.
 * @property {string} cardId - Provider id code.
 * @property {string} fingerprint - Key fingerprint row.
 * @property {string} fingerprintCode - Key fingerprint code.
 * @property {string} meters - Spend meter stack.
 * @property {string} meter - One spend meter row.
 * @property {string} meterLabel - Spend meter label.
 * @property {string} progress - Progress meter wrapper.
 * @property {string} meterValue - Spend meter value text.
 * @property {string} meta - Definition list of provider metadata.
 * @property {string} metaRow - One metadata row.
 * @property {string} metaTerm - Metadata term typography.
 * @property {string} metaValue - Metadata value alignment.
 * @property {string} chips - Chip list reset.
 * @property {string} chip - One monospace chip.
 * @property {string} code - Inline code typography.
 * @property {string} muted - Muted secondary text.
 * @property {string} settings - Settings disclosure top border.
 * @property {string} settingsSummary - Settings disclosure summary.
 * @property {string} settingsForm - Settings form column.
 * @property {string} fieldset - Field group column.
 * @property {string} field - One field column.
 * @property {string} fieldLabel - Field label typography.
 * @property {string} fieldHint - Field hint typography.
 * @property {string} input - Library input/select surface classes.
 * @property {string} checkbox - Checkbox size classes.
 * @property {string} catalog - Catalog panel surface.
 * @property {string} routing - Routing panel surface.
 * @property {string} sectionHeader - Panel header column.
 * @property {string} sectionTitle - Panel title.
 * @property {string} filters - Catalog filters row.
 * @property {string} filter - One filter wrapper.
 * @property {string} tableWrap - Scrollable catalog table region.
 * @property {string} table - Catalog table typography.
 * @property {string} tableHeadCell - Catalog table header cell.
 * @property {string} tableCell - Catalog table body cell.
 * @property {string} providerName - Provider label cell text.
 * @property {string} toggles - Trigger switches column.
 * @property {string} toggle - One trigger switch row.
 * @property {string} note - Routing note surface.
 * @interface IHarnessProvidersTheme
 * @memberOf module:harness-ui/providers/theme
 */
export interface IHarnessProvidersTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly subtitle: string;
  readonly actions: string;
  readonly count: string;
  readonly scope: string;
  readonly budget: string;
  readonly budgetTone: Readonly<Record<HarnessProviderBudgetState, string>>;
  readonly button: string;
  readonly importButton: string;
  readonly addButton: string;
  readonly empty: string;
  readonly body: string;
  readonly main: string;
  readonly cards: string;
  readonly card: string;
  readonly cardArticle: string;
  readonly cardHeader: string;
  readonly cardTitle: string;
  readonly cardBadges: string;
  readonly badge: string;
  readonly badgeTone: Readonly<Record<HarnessProviderHealthState, string>>;
  readonly cardId: string;
  readonly fingerprint: string;
  readonly fingerprintCode: string;
  readonly meters: string;
  readonly meter: string;
  readonly meterLabel: string;
  readonly progress: string;
  readonly meterValue: string;
  readonly meta: string;
  readonly metaRow: string;
  readonly metaTerm: string;
  readonly metaValue: string;
  readonly chips: string;
  readonly chip: string;
  readonly code: string;
  readonly muted: string;
  readonly settings: string;
  readonly settingsSummary: string;
  readonly settingsForm: string;
  readonly fieldset: string;
  readonly field: string;
  readonly fieldLabel: string;
  readonly fieldHint: string;
  readonly input: string;
  readonly checkbox: string;
  readonly catalog: string;
  readonly routing: string;
  readonly sectionHeader: string;
  readonly sectionTitle: string;
  readonly filters: string;
  readonly filter: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly tableHeadCell: string;
  readonly tableCell: string;
  readonly providerName: string;
  readonly toggles: string;
  readonly toggle: string;
  readonly note: string;
}

/** @description Tailwind classes consumed by the providers page. @const harnessProvidersTheme @type {IHarnessProvidersTheme} */
export const harnessProvidersTheme = {
  root: 'dcf-harness-providers-page flex flex-col gap-4 p-4 text-gray-900 dark:text-white',
  header: 'flex flex-wrap items-start justify-between gap-3',
  heading: 'flex flex-col gap-1',
  title: 'm-0 text-xl leading-tight font-[650]',
  subtitle: 'm-0 max-w-[60ch] text-sm text-gray-500 dark:text-gray-400',
  actions: 'inline-flex flex-wrap items-center justify-end gap-2',
  count:
    'inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-primary-50 px-2 font-semibold tabular-nums text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-400',
  scope:
    'inline-flex h-7 items-center rounded-full border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-300',
  budget:
    'inline-flex h-7 items-center gap-1 rounded-full border border-gray-200 bg-white px-3 text-xs font-semibold whitespace-nowrap tabular-nums text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white',
  budgetTone: {
    unset: '',
    ok: 'border-success-300 text-success-700 dark:border-success-500/40 dark:text-success-400',
    warning: 'border-warning-300 text-warning-700 dark:border-warning-500/40 dark:text-warning-400',
    'hard-stop': 'border-error-500 text-error-600 dark:border-error-400 dark:text-error-400',
  },
  button:
    'min-h-9 cursor-pointer rounded-[0.625rem] border border-gray-200 bg-primary-50 px-3 font-[inherit] text-sm font-semibold text-primary-700 hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-primary-500/[0.12] dark:text-primary-400 dark:hover:bg-primary-500/20 dark:focus-visible:outline-primary-400',
  importButton: '',
  addButton: 'self-stretch text-center',
  empty:
    'm-0 rounded-[0.875rem] border border-dashed border-gray-200 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300',
  body: 'grid grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] items-start gap-4 max-[960px]:grid-cols-1',
  main: 'flex min-w-0 flex-col gap-4',
  cards: 'm-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3 p-0',
  card: 'block',
  cardArticle:
    'flex h-full flex-col gap-3 rounded-[0.875rem] border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-white/[0.03]',
  cardHeader: 'flex flex-wrap items-baseline justify-between gap-2',
  cardTitle: 'm-0 text-base font-[650]',
  cardBadges: 'inline-flex flex-wrap items-center gap-2',
  badge:
    'rounded-full border border-gray-200 px-2 py-px text-[0.6875rem] font-[650] tracking-[0.04em] uppercase dark:border-gray-700',
  badgeTone: {
    connected: 'border-success-300 bg-success-50 dark:border-success-500/40 dark:bg-success-500/10',
    unavailable: 'border-error-500 bg-error-50 dark:border-error-500/40 dark:bg-error-500/10',
    catalog: 'text-gray-600 dark:text-gray-300',
  },
  cardId: 'font-mono text-xs text-gray-500 dark:text-gray-400',
  fingerprint:
    'm-0 flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400',
  fingerprintCode: 'font-mono text-[0.8125rem] break-words',
  meters: 'flex flex-col gap-2',
  meter:
    'flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300',
  meterLabel: 'min-w-[3.25rem] font-semibold',
  progress: 'min-w-0 flex-1',
  meterValue: 'whitespace-nowrap tabular-nums',
  meta: 'm-0 flex flex-col gap-2',
  metaRow: 'flex flex-wrap items-baseline justify-between gap-3',
  metaTerm:
    'text-xs tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  metaValue: 'min-w-0 text-right',
  chips: 'm-0 flex list-none flex-wrap justify-end gap-1 p-0',
  chip:
    'rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 font-mono text-xs dark:border-gray-700 dark:bg-white/[0.04]',
  code: 'font-mono text-[0.8125rem] break-words',
  muted: 'text-[0.8125rem] text-gray-500 dark:text-gray-400',
  settings: 'border-t border-gray-200 pt-2 dark:border-gray-700',
  settingsSummary:
    'cursor-pointer text-sm font-semibold focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  settingsForm: 'flex flex-col gap-3 pt-3',
  fieldset: 'm-0 flex flex-col gap-3 border-0 p-0',
  field: 'flex flex-col gap-1',
  fieldLabel: 'inline-flex gap-1 text-[0.8125rem] font-semibold',
  fieldHint: 'm-0 text-xs text-gray-500 dark:text-gray-400',
  input:
    'min-h-9 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 font-[inherit] text-sm text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  checkbox: 'h-6 w-6 min-h-6 min-w-6',
  catalog:
    'flex flex-col gap-3 rounded-[0.875rem] border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-white/[0.03]',
  routing:
    'flex flex-col gap-3 rounded-[0.875rem] border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-white/[0.03]',
  sectionHeader: 'flex flex-col gap-1',
  sectionTitle: 'm-0 text-[0.95rem] font-[650]',
  filters: 'inline-flex flex-wrap items-center gap-2',
  filter: 'flex flex-col gap-1',
  tableWrap: 'overflow-x-auto',
  table: 'w-full border-collapse text-[0.8125rem]',
  tableHeadCell:
    'border-b border-gray-200 px-2.5 py-2 text-left text-[0.6875rem] font-semibold tracking-[0.04em] whitespace-nowrap text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400',
  tableCell:
    'border-b border-gray-200 px-2.5 py-2 text-left align-middle whitespace-nowrap dark:border-gray-700',
  providerName: 'font-semibold',
  toggles: 'm-0 flex flex-col gap-2 border-0 p-0',
  toggle: 'flex items-center gap-2 text-[0.8125rem]',
  note:
    'm-0 rounded-[0.625rem] bg-primary-50 px-3 py-2 text-xs text-gray-600 dark:bg-primary-500/[0.12] dark:text-gray-300',
} as const satisfies IHarnessProvidersTheme;
