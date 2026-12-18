/**
 * @module harness-ui/workspaces/harness-workspaces-list/theme
 * @description Tailwind class slots of the harness workspaces list.
 * @summary Holds the class strings rendered by {@link HarnessWorkspacesList} and
 * {@link HarnessWorkspaceCardComponent}. Every slot is a plain Tailwind class string; colours
 * come from the library palette and carry their `dark:` counterpart in the same string. Hook
 * classes use the `dcfh-` prefix.
 */

/**
 * @description Filter mode of the workspaces list.
 * @typedef {'all' | 'withSessions' | 'withoutSessions'} WorkspaceListFilter
 * @memberOf module:harness-ui/workspaces/harness-workspaces-list/theme
 */
export type WorkspaceListFilter = 'all' | 'withSessions' | 'withoutSessions';

/**
 * @description Sort mode of the workspaces list.
 * @typedef {'updatedDesc' | 'updatedAsc' | 'titleAsc'} WorkspaceListSort
 * @memberOf module:harness-ui/workspaces/harness-workspaces-list/theme
 */
export type WorkspaceListSort = 'updatedDesc' | 'updatedAsc' | 'titleAsc';

/**
 * @description Tailwind class slots rendered by the harness workspaces list and its cards.
 * @interface IHarnessWorkspacesListTheme
 * @memberOf module:harness-ui/workspaces/harness-workspaces-list/theme
 */
export interface IHarnessWorkspacesListTheme {
  readonly container: string;
  readonly root: string;
  readonly toolbar: string;
  readonly search: string;
  readonly select: string;
  readonly selectField: string;
  readonly tabs: string;
  readonly section: string;
  readonly sectionTitle: string;
  readonly panel: string;
  readonly list: string;
  readonly grid: string;
  readonly card: string;
  readonly cardEnter: string;
  readonly cardBody: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly bookmark: string;
  readonly cardMeta: string;
  readonly cardDate: string;
  readonly cardPath: string;
  readonly cardFooter: string;
  readonly startButton: string;
  readonly loading: string;
  readonly state: string;
  readonly stateError: string;
  readonly emptyHost: string;
  readonly tableHost: string;
  readonly alert: string;
  readonly sentinel: string;
}

/**
 * @description Theme of the harness workspaces list.
 * @const harnessWorkspacesListTheme
 * @type {IHarnessWorkspacesListTheme}
 * @memberOf module:harness-ui/workspaces/harness-workspaces-list/theme
 */
export const harnessWorkspacesListTheme = {
  container: 'flex w-full flex-col text-sm text-gray-700 dark:text-gray-200',
  root: 'dcfh-workspaces-list flex h-full min-h-0 flex-col gap-4 p-2 text-gray-900 dark:text-white',
  toolbar: 'dcfh-workspaces-list__toolbar flex flex-col gap-3 lg:flex-row lg:items-center',
  search: 'dcfh-workspaces-list__search min-w-0 flex-1',
  select: 'dcfh-workspaces-list__select w-full',
  selectField: 'dcfh-workspaces-list__select-field w-full shrink-0 lg:w-52',
  tabs: 'dcfh-workspaces-list__tabs min-h-0',
  section: 'dcfh-workspaces-list__section flex flex-col gap-3',
  sectionTitle:
    'dcfh-workspaces-list__section-title mb-0! text-base! font-semibold! text-gray-900! dark:text-white!',
  panel: 'dcfh-workspaces-list__panel',
  list: 'dcfh-workspaces-list__list dcfh-workspaces-list__grid',
  grid: 'dcfh-workspaces-list__grid',
  card:
    'dcfh-workspaces-list__card h-full rounded-xl! border-gray-200! shadow-theme-xs! dark:border-gray-700!',
  cardEnter: 'animate-[dcfh-fade-rise_160ms_ease-out_both]',
  cardBody: 'dcfh-workspaces-list__card-body flex h-full min-h-[170px] flex-col gap-3',
  cardHead: 'dcfh-workspaces-list__card-head flex items-start justify-between gap-2',
  cardTitle:
    'dcfh-workspaces-list__card-title mb-0! text-base! font-semibold! text-gray-900! dark:text-white!',
  bookmark: 'dcfh-workspaces-list__bookmark shrink-0 text-gray-500 dark:text-gray-400',
  cardMeta: 'dcfh-workspaces-list__card-meta flex flex-wrap items-center gap-2',
  cardDate: 'dcfh-workspaces-list__card-date text-xs font-bold tabular-nums text-gray-500 dark:text-gray-400',
  cardPath:
    'dcfh-workspaces-list__card-path block truncate font-mono text-xs text-gray-500 dark:text-gray-400',
  cardFooter:
    'dcfh-workspaces-list__card-footer mt-auto flex items-center justify-end gap-2 border-t border-gray-200 pt-3 dark:border-gray-700',
  startButton: 'dcfh-workspaces-list__start',
  loading: 'dcfh-workspaces-list__loading flex items-center justify-center gap-2 py-10 text-sm text-gray-500 dark:text-gray-400',
  state: 'dcfh-workspaces-list__state m-0 text-sm text-gray-500 dark:text-gray-400',
  stateError: 'dcfh-workspaces-list__state-error m-0 text-sm text-error-600 dark:text-error-400',
  emptyHost: 'dcfh-workspaces-list__empty py-6',
  tableHost: 'dcfh-workspaces-list__table min-h-0',
  alert: 'dcfh-workspaces-list__alert flex items-center justify-between gap-2 rounded-lg border border-error-200 px-3 py-2 text-sm text-error-600 dark:border-error-500/40 dark:text-error-400',
  sentinel: 'dcfh-workspaces-list__sentinel h-1 w-full',
} as const satisfies IHarnessWorkspacesListTheme;
