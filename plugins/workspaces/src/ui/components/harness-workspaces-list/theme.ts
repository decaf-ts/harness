/**
 * @module harness-workspaces/ui/components/harness-workspaces-list/theme
 * @description Tailwind class slots of the harness workspaces list.
 * @summary Holds the class strings rendered by {@link HarnessWorkspacesList} and
 * {@link HarnessWorkspaceCardComponent}. Every slot is a plain Tailwind class string; colours
 * come from the library palette and carry their `dark:` counterpart in the same string. The
 * root keeps the non-BEM `dcf-harness-workspaces-list` hook; the cards grid keeps the
 * non-BEM `dcf-harness-workspaces-grid` hook required by the irreducible scss rule.
 */
import type { DcfButtonComponent } from "@decaf-ts/for-angular";

/** Theme override accepted by the library button `theme` input. */
type ButtonThemeInput = NonNullable<ReturnType<DcfButtonComponent["theme"]>>;

/**
 * @description Filter mode of the workspaces list.
 * @typedef {'all' | 'withSessions' | 'withoutSessions'} WorkspaceListFilter
 * @memberOf module:harness-workspaces/ui/components/harness-workspaces-list/theme
 */
export type WorkspaceListFilter = 'all' | 'withSessions' | 'withoutSessions';

/**
 * @description Sort mode of the workspaces list.
 * @typedef {'updatedDesc' | 'updatedAsc' | 'titleAsc'} WorkspaceListSort
 * @memberOf module:harness-workspaces/ui/components/harness-workspaces-list/theme
 */
export type WorkspaceListSort = 'updatedDesc' | 'updatedAsc' | 'titleAsc';

/**
 * @description Tailwind class slots rendered by the harness workspaces list and its cards.
 * @interface IHarnessWorkspacesListTheme
 * @memberOf module:harness-workspaces/ui/components/harness-workspaces-list/theme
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
  readonly sectionPinned: string;
  readonly sectionTitle: string;
  readonly list: string;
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
  readonly startButtonTheme: ButtonThemeInput;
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
 * @memberOf module:harness-workspaces/ui/components/harness-workspaces-list/theme
 */
export const harnessWorkspacesListTheme = {
  container: 'flex w-full flex-col text-sm text-gray-700 dark:text-gray-200',
  root: 'dcf-harness-workspaces-list flex h-full min-h-0 flex-col gap-4 p-2 text-gray-900 dark:text-white',
  toolbar: 'flex flex-col gap-3 lg:flex-row lg:items-center',
  search: 'min-w-0 flex-1',
  select: 'w-full',
  selectField: 'w-full shrink-0 lg:w-52',
  tabs: 'min-h-0',
  section: 'flex flex-col gap-3',
  sectionPinned: 'flex flex-col gap-3 mb-6',
  sectionTitle:
    'mb-0! text-base! font-semibold! text-[var(--dcf-harness-fg)]!',
  list: 'dcf-harness-workspaces-grid',
  card:
    'h-full rounded-xl! border-[var(--dcf-harness-color-border)]! shadow-theme-xs!',
  cardEnter: 'animate-[dcf-harness-workspaces-enter_160ms_ease-out_both]',
  cardBody: 'flex h-full min-h-[170px] flex-col gap-3',
  cardHead: 'flex items-start justify-between gap-2',
  cardTitle:
    'mb-0! text-base! font-semibold! text-[var(--dcf-harness-fg)]!',
  bookmark: 'shrink-0 text-gray-500 dark:text-gray-400',
  cardMeta: 'flex flex-wrap items-center gap-2',
  cardDate: 'text-xs font-bold tabular-nums text-gray-500 dark:text-gray-400',
  cardPath:
    'block truncate font-mono text-xs text-gray-500 dark:text-gray-400',
  cardFooter:
    'mt-auto flex items-center justify-end gap-2 border-t border-gray-200 pt-3 dark:border-gray-700',
  // Harness primary pair: the library `primary-500` resolves light in dark mode, while these
  // tokens swap fill and contrast with the palette (same pair as the chat send/stop buttons).
  startButtonTheme: {
    color: {
      primary: {
        solid:
          'border border-transparent bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)] shadow-theme-xs hover:bg-[var(--dcf-harness-color-primary)]',
      },
    },
  } as ButtonThemeInput,
  loading: 'flex items-center justify-center gap-2 py-10 text-sm text-gray-500 dark:text-gray-400',
  state: 'm-0 text-sm text-gray-500 dark:text-gray-400',
  stateError: 'm-0 text-sm text-error-600 dark:text-error-300',
  emptyHost: 'py-6',
  tableHost: 'min-h-0',
  alert: 'flex items-center justify-between gap-2 rounded-lg border border-error-200 px-3 py-2 text-sm text-error-600 dark:border-error-500/40 dark:text-error-300',
  sentinel: 'h-1 w-full',
} as const satisfies IHarnessWorkspacesListTheme;
