/**
 * @module harness-workspaces/ui/components/list/theme
 * @description Tailwind class slots of the harness workspace sessions list.
 * @summary Holds the class strings rendered by {@link DcfHarnessWorkspacesListComponent} itself: the root,
 * the header, the group wrappers, the archived-only empty view, the search status lines and the
 * loading/error states. The sections it places own their class maps (`row`, `filter`, `folder`,
 * `pinned`, `conversations`, `archive-dialog`), which take `iconButton`, `iconButtonCompact` and
 * `searchEmpty` from here. Every slot is a plain Tailwind utility string; colour utilities carry
 * their `dark:` counterpart in the same string and come from the library palette.
 */

/**
 * @description Tailwind class slots rendered by the harness workspace sessions list.
 * @summary Colours come from the palette (`gray-*`, `white`, `primary-*`, `warning-*`,
 * `success-*`); muted text uses `text-[var(--dcf-harness-fg-muted)]`. The root carries only the
 * non-BEM `dcf-harness-sessions-list` hook; tests select through roles and `data-testid`s.
 * @property {string} root - Root hook and column layout.
 * @property {string} header - Scoped header row (34 px, padding, gap, radius).
 * @property {string} headerActions - Trailing icon button group of the scoped header.
 * @property {string} orchestrationButton - Orchestration pill (28 px, 12/18 px, 0.5 px outline).
 * @property {string} iconButton - 28 px circle icon button.
 * @property {string} iconButtonCompact - Compact icon button (24 px hit area, 16 px icon).
 * @property {string} empty - Global empty text.
 * @property {string} list - Scrolling list region (2 px gap, bottom padding, stable gutter).
 * @property {string} group - Multi-workspace group wrapper.
 * @property {string} groupHeader - Foldable group header row.
 * @property {string} groupActions - Group trailing action group.
 * @property {string} archivedEmpty - Archived-only empty view block.
 * @property {string} archivedEmptyIcon - Archived-only empty view icon circle.
 * @property {string} archivedEmptyText - Archived-only empty view text.
 * @property {string} archivedEmptyAction - Archived-only empty view "view others" button.
 * @property {string} searchEmpty - No-match message.
 * @property {string} searchStatus - Search status line (overflow notice).
 * @property {string} state - Loading/status block.
 * @property {string} emptyState - Library empty-state host reset.
 * @interface IHarnessWorkspacesListTheme
 * @memberOf module:harness-workspaces/ui/components/list/theme
 */
export interface IHarnessWorkspacesListTheme {
  readonly root: string;
  readonly header: string;
  readonly headerFixed: string;
  readonly headerActions: string;
  readonly orchestrationButton: string;
  readonly iconButton: string;
  readonly iconButtonCompact: string;
  readonly empty: string;
  readonly list: string;
  readonly group: string;
  readonly groupHeader: string;
  readonly groupActions: string;
  readonly archivedEmpty: string;
  readonly archivedEmptyIcon: string;
  readonly archivedEmptyText: string;
  readonly archivedEmptyAction: string;
  readonly searchEmpty: string;
  readonly searchStatus: string;
  readonly state: string;
  readonly emptyState: string;
}

/**
 * @description Theme of the harness workspace sessions list.
 * @summary `as const satisfies` keeps every class string literal while the compiler enforces
 * coverage of {@link IHarnessWorkspacesListTheme}.
 * @const harnessWorkspacesListTheme
 * @type {IHarnessWorkspacesListTheme}
 * @memberOf module:harness-workspaces/ui/components/list/theme
 */
export const harnessWorkspacesListTheme = {
  root: 'dcf-harness-sessions-list flex min-h-0 w-full flex-col text-[var(--dcf-harness-fg)]',
  header: 'flex h-[34px] items-center gap-[6px] rounded-lg px-2 text-[var(--dcf-harness-fg)] select-none',
  headerFixed: 'cursor-default',
  headerActions: 'relative flex shrink-0 items-center gap-1',
  orchestrationButton:
    'inline-flex h-7 items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-[10px] text-xs leading-[calc(var(--dcf-font-size)*18/14)] font-medium text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  iconButton:
    'inline-flex size-7 items-center justify-center rounded-full text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50',
  iconButtonCompact:
    'inline-flex size-6 items-center justify-center rounded text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50',
  empty: 'm-0 py-4 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg-muted)]',
  list: 'flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto pb-4 [scrollbar-gutter:stable]',
  group: 'flex flex-col gap-[2px] pb-1',
  groupHeader:
    'group flex h-[34px] w-full items-center gap-[6px] rounded-lg px-2 text-[var(--dcf-harness-fg)] outline-hidden',
  groupActions: 'relative flex shrink-0 items-center gap-1',
  archivedEmpty: 'flex flex-col items-center gap-2 px-4 py-8 text-center',
  archivedEmptyIcon: 'flex size-10 items-center justify-center rounded-full text-[var(--dcf-harness-fg-muted)]',
  archivedEmptyText: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg-muted)]',
  archivedEmptyAction:
    'cursor-pointer bg-transparent px-2 py-1 text-[length:calc(var(--dcf-font-size)*13/14)] font-medium text-[var(--dcf-harness-color-brand-primary)] outline-hidden hover:underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchEmpty: 'm-0 px-3 py-4 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg-muted)]',
  searchStatus: 'm-0 px-3 py-2.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  state: 'flex flex-1 items-center justify-center gap-2 p-4 text-sm text-[var(--dcf-harness-fg-muted)]',
  emptyState: 'border-0 bg-transparent p-2 shadow-none',
} as const satisfies IHarnessWorkspacesListTheme;
