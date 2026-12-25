/**
 * @module harness-ui/workspaces/harness-workspace-sessions-list/theme
 * @description Tailwind class slots of the harness workspace sessions list.
 * @summary Holds every class string rendered by {@link HarnessWorkspaceSessionsList}. Every slot is
 * a plain Tailwind utility string; colour utilities carry their `dark:` counterpart in the same
 * string and come from the library palette. Geometry follows the reference engine page: 34 px
 * header, 32 px session rows, 28 px section headers, 20×20 search control, 28 px circle icon
 * buttons, 28 px search input, 48 px search result rows and the 5-row collapse overflow control.
 */

/**
 * @description Tailwind class slots rendered by the harness workspace sessions list.
 * @summary Colours come from the palette (`gray-*`, `white`, `primary-*`, `warning-*`,
 * `success-*`); muted text uses `text-[var(--dcf-harness-fg-muted)]`. The root carries only the
 * non-BEM `dcf-harness-sessions-list` hook; tests select through roles and `data-testid`s.
 * @property {string} root - Root hook and column layout.
 * @property {string} hostFull - Full-width host class for row and control buttons.
 * @property {string} rowButtonHost - Growing row button host that leaves action space in flow.
 * @property {string} header - Project header row base (34 px, padding, gap, radius).
 * @property {string} headerFixed - Fixed header addition (non-foldable cursor).
 * @property {string} folder - Leading 16 px folder icon slot.
 * @property {string} headerTitle - Workspace title (single-line ellipsis, 14/20 px).
 * @property {string} workspaceSelector - Relative wrapper of the scoped workspace selector.
 * @property {string} workspaceTriggerHost - Flex host of the selector trigger button.
 * @property {string} workspaceTrigger - Scoped workspace selector trigger (chevron pill geometry).
 * @property {string} selectorChevron - 14 px selector chevron slot.
 * @property {string} workspaceMenu - Workspace selector dropdown panel.
 * @property {string} workspaceSearchWrap - Relative wrapper of the selector search field.
 * @property {string} workspaceSearchIcon - Search icon laid over the start of the field.
 * @property {string} workspaceSearchField - Selector search field (36 px, borderless fill).
 * @property {string} workspaceDivider - Line between the search field and the list.
 * @property {string} workspaceList - Scrolling list of the selector.
 * @property {string} workspaceItem - Workspace selector menu item (32 px row).
 * @property {string} workspaceItemLabel - Workspace selector item label.
 * @property {string} workspaceItemCheck - Check mark of the current workspace.
 * @property {string} headerActions - Trailing icon button group.
 * @property {string} orchestrationButton - Orchestration pill (28 px, 12/18 px, 0.5 px outline).
 * @property {string} iconButton - 28 px circle icon button.
 * @property {string} iconButtonCompact - Compact icon button (24 px hit area, 16 px icon).
 * @property {string} searchButton - Search toggle button (20 px box, 14 px icon).
 * @property {string} sectionHeader - Section header wrapper (8 px top margin).
 * @property {string} sectionHeaderButton - Full-width section toggle button (28 px).
 * @property {string} sectionChevron - 14 px section chevron slot.
 * @property {string} sectionTitle - Section label (12/18 px, medium).
 * @property {string} emptySection - Empty section text (padding 6 px 12 px 6 px 28 px).
 * @property {string} empty - Global empty text.
 * @property {string} list - Scrolling list region (2 px gap, bottom padding, stable gutter).
 * @property {string} group - Multi-workspace group wrapper.
 * @property {string} groupHeader - Foldable group header row.
 * @property {string} groupToggle - Group header fold button.
 * @property {string} groupTitle - Group title (14/20 px ellipsis).
 * @property {string} groupChevron - 14 px group chevron slot.
 * @property {string} groupActions - Group trailing action group.
 * @property {string} sessionRow - Session row button (32 px, radius 8 px).
 * @property {string} sessionRowSelected - Selected session row (same fill as hover).
 * @property {string} sessionStatusSlot - 16×20 px status slot.
 * @property {string} statusDot - 6 px dot core.
 * @property {string} statusDotWarning - Warning dot colour.
 * @property {string} statusSpinner - 14 px ongoing spinner.
 * @property {string} visuallyHidden - Screen-reader-only text.
 * @property {string} sessionTitle - Session title (14/20 px ellipsis, 4/6 px margins).
 * @property {string} sessionTime - Compact relative time (12/20 px muted).
 * @property {string} overflowButton - 5-row collapse overflow button.
 * @property {string} searchBox - Search bar row (margin 2 px 4 px 6 px).
 * @property {string} searchInput - 28 px search input with the text-field focus pattern.
 * @property {string} searchClear - 28 px clear button.
 * @property {string} searchResultRow - Search result row (min 48 px).
 * @property {string} searchResultSelected - Selected search result row.
 * @property {string} searchResultHeading - Result heading row.
 * @property {string} searchResultTitle - Result title (14/20 px ellipsis).
 * @property {string} searchResultMeta - Result workspace meta (indented 20 px).
 * @property {string} searchEmpty - No-match message.
 * @property {string} searchStatus - Search status line (overflow notice).
 * @property {string} state - Loading/status block.
 * @property {string} emptyState - Library empty-state host reset.
 * @interface IHarnessWorkspaceSessionsListTheme
 * @memberOf module:harness-ui/workspaces/harness-workspace-sessions-list/theme
 */
export interface IHarnessWorkspaceSessionsListTheme {
  readonly root: string;
  readonly hostFull: string;
  readonly rowButtonHost: string;
  readonly header: string;
  readonly headerFixed: string;
  readonly folder: string;
  readonly headerTitle: string;
  readonly workspaceSelector: string;
  readonly workspaceTriggerHost: string;
  readonly workspaceTrigger: string;
  readonly selectorChevron: string;
  readonly workspaceMenu: string;
  readonly workspaceSearchWrap: string;
  readonly workspaceSearchIcon: string;
  readonly workspaceSearchField: string;
  readonly workspaceDivider: string;
  readonly workspaceList: string;
  readonly workspaceItem: string;
  readonly workspaceItemLabel: string;
  readonly workspaceItemCheck: string;
  readonly headerActions: string;
  readonly orchestrationButton: string;
  readonly iconButton: string;
  readonly iconButtonCompact: string;
  readonly searchButton: string;
  readonly sectionHeader: string;
  readonly sectionHeaderButton: string;
  readonly sectionChevron: string;
  readonly sectionTitle: string;
  readonly emptySection: string;
  readonly empty: string;
  readonly list: string;
  readonly group: string;
  readonly groupHeader: string;
  readonly groupToggle: string;
  readonly groupTitle: string;
  readonly groupChevron: string;
  readonly groupActions: string;
  readonly sessionRowHost: string;
  readonly sessionRow: string;
  readonly sessionRowSelected: string;
  readonly sessionRowArchived: string;
  readonly rowActions: string;
  readonly rowMenu: string;
  readonly rowMenuItem: string;
  readonly viewMenu: string;
  readonly viewMenuItem: string;
  readonly archivedEmpty: string;
  readonly archivedEmptyIcon: string;
  readonly archivedEmptyText: string;
  readonly archivedEmptyAction: string;
  readonly archiveActivity: string;
  readonly archiveStatus: string;
  readonly archiveError: string;
  readonly archiveActions: string;
  readonly sessionStatusSlot: string;
  readonly forkIcon: string;
  readonly statusDot: string;
  readonly statusDotWarning: string;
  readonly statusSpinner: string;
  readonly visuallyHidden: string;
  readonly sessionTitle: string;
  readonly sessionTime: string;
  readonly overflowButton: string;
  readonly searchBox: string;
  readonly searchInput: string;
  readonly searchClear: string;
  readonly searchResultHost: string;
  readonly searchResultRow: string;
  readonly searchResultSelected: string;
  readonly searchResultArchived: string;
  readonly searchResultHeading: string;
  readonly searchResultTitle: string;
  readonly searchResultMeta: string;
  readonly searchEmpty: string;
  readonly searchStatus: string;
  readonly state: string;
  readonly emptyState: string;
}

/**
 * @description Theme of the harness workspace sessions list.
 * @summary `as const satisfies` keeps every class string literal while the compiler enforces
 * coverage of {@link IHarnessWorkspaceSessionsListTheme}.
 * @const harnessWorkspaceSessionsListTheme
 * @type {IHarnessWorkspaceSessionsListTheme}
 * @memberOf module:harness-ui/workspaces/harness-workspace-sessions-list/theme
 */
export const harnessWorkspaceSessionsListTheme = {
  root: 'dcf-harness-sessions-list flex min-h-0 w-full flex-col text-[var(--dcf-harness-fg)]',
  hostFull: 'flex w-full min-w-0 [&>div]:flex [&>div]:w-full [&>div]:min-w-0',
  rowButtonHost: 'flex min-w-0 flex-1 [&>div]:flex [&>div]:w-full [&>div]:min-w-0',
  header: 'flex h-[34px] items-center gap-[6px] rounded-lg px-2 text-[var(--dcf-harness-fg)] select-none',
  headerFixed: 'cursor-default',
  folder: 'flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  headerTitle: 'min-w-0 flex-1 truncate text-sm leading-[calc(var(--dcf-font-size)*20/14)]',
  workspaceSelector: 'relative flex min-w-0 flex-1 items-center',
  workspaceTriggerHost: 'flex min-w-0 flex-1 [&>div]:flex [&>div]:min-w-0 [&>div]:flex-1',
  workspaceTrigger:
    'flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md bg-transparent px-2 text-left text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  selectorChevron: 'flex size-[14px] shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  workspaceMenu:
    'absolute left-0 right-0 top-full z-40 mt-1 flex max-h-72 flex-col gap-1 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  workspaceSearchWrap: 'relative flex w-full shrink-0 items-center',
  workspaceSearchIcon:
    'pointer-events-none absolute left-2.5 top-1/2 z-10 flex -translate-y-1/2 text-[var(--dcf-harness-fg-muted)]',
  workspaceSearchField:
    'h-9! w-full! rounded-lg! border-0! bg-[var(--dcf-harness-interactive-hover)]! pl-8! pr-3! text-[length:calc(var(--dcf-font-size)*13/14)]! text-[var(--dcf-harness-fg)]! placeholder:text-[var(--dcf-harness-fg-muted)]! shadow-none! focus:ring-2! focus:ring-[var(--dcf-harness-color-brand-primary)]/20! focus:border-0! focus:outline-hidden! dark:bg-[var(--dcf-harness-interactive-hover)]! dark:text-[var(--dcf-harness-fg)]! dark:placeholder:text-[var(--dcf-harness-fg-muted)]! dark:border-0! dark:focus:ring-[var(--dcf-harness-color-brand-primary)]/20!',
  workspaceDivider: 'my-1 h-px w-full shrink-0 bg-[var(--dcf-harness-color-border-overlay)]',
  workspaceList: 'flex min-h-0 flex-1 flex-col overflow-y-auto',
  workspaceItem:
    'flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 text-left text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  workspaceItemLabel: 'min-w-0 flex-1 truncate',
  workspaceItemCheck: 'flex size-[14px] shrink-0 items-center justify-center',
  headerActions: 'relative flex shrink-0 items-center gap-1',
  orchestrationButton:
    'inline-flex h-7 items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-[10px] text-xs leading-[calc(var(--dcf-font-size)*18/14)] font-medium text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  iconButton:
    'inline-flex size-7 items-center justify-center rounded-full text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50',
  iconButtonCompact:
    'inline-flex size-6 items-center justify-center rounded text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50',
  searchButton:
    'inline-flex size-5 items-center justify-center rounded text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50',
  sectionHeader: 'mt-2',
  sectionHeaderButton:
    'flex h-7 w-full items-center gap-[6px] rounded-md px-[10px] text-left text-xs leading-[calc(var(--dcf-font-size)*18/14)] font-medium text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  sectionChevron: 'flex size-[14px] shrink-0 items-center justify-center',
  sectionTitle: 'min-w-0 flex-1 truncate',
  emptySection: 'm-0 py-1.5 pr-3 pl-7 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  empty: 'm-0 py-4 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg-muted)]',
  list: 'flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto pb-4 [scrollbar-gutter:stable]',
  group: 'flex flex-col gap-[2px] pb-1',
  groupHeader:
    'group flex h-[34px] w-full items-center gap-[6px] rounded-lg px-2 text-[var(--dcf-harness-fg)] outline-hidden',
  groupToggle:
    'flex min-w-0 flex-1 cursor-pointer items-center gap-[6px] rounded-md bg-transparent p-0 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  groupTitle: 'min-w-0 flex-1 truncate text-sm leading-[calc(var(--dcf-font-size)*20/14)]',
  groupChevron: 'flex size-[14px] shrink-0 items-center justify-center transition-transform duration-150',
  groupActions: 'relative flex shrink-0 items-center gap-1',
  sessionRowHost: 'group relative flex w-full min-w-0 items-center',
  sessionRow:
    'flex h-8 w-full cursor-pointer items-center rounded-lg px-2 text-left text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  sessionRowSelected:
    'flex h-8 w-full cursor-pointer items-center rounded-lg bg-[var(--dcf-harness-interactive-active)] px-2 text-left text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  sessionRowArchived:
    'flex h-8 w-full cursor-default items-center rounded-lg px-2 text-left text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  rowActions:
    'relative z-10 hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex data-[menu-open=true]:flex [@media(pointer:coarse)]:flex',
  rowMenu:
    'absolute top-full right-0 z-40 mt-1 flex min-w-48 flex-col gap-0.5 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  rowMenuItem:
    'flex w-full cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  viewMenu:
    'absolute top-full right-0 z-40 mt-1 flex min-w-56 flex-col gap-0.5 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  viewMenuItem:
    'flex w-full cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  archivedEmpty: 'flex flex-col items-center gap-2 px-4 py-8 text-center',
  archivedEmptyIcon: 'flex size-10 items-center justify-center rounded-full text-[var(--dcf-harness-fg-muted)]',
  archivedEmptyText: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg-muted)]',
  archivedEmptyAction:
    'cursor-pointer bg-transparent px-2 py-1 text-[length:calc(var(--dcf-font-size)*13/14)] font-medium text-[var(--dcf-harness-color-brand-primary)] outline-hidden hover:underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  archiveActivity: 'm-0 flex list-disc flex-col gap-1 pl-5 text-sm leading-[calc(var(--dcf-font-size)*22/14)] text-[var(--dcf-harness-fg)]',
  archiveStatus: 'm-0 mt-3 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  archiveError: 'm-0 mt-3 text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-color-text-danger)]',
  archiveActions: 'flex w-full flex-wrap items-center justify-end gap-2',
  sessionStatusSlot: 'flex h-5 w-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  forkIcon: 'flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  statusDot: 'inline-block size-1.5 rounded-full bg-current',
  statusDotWarning: 'text-[var(--dcf-harness-color-warning)]',
  statusSpinner:
    'inline-block size-3.5 animate-spin rounded-full border-2 border-[var(--dcf-harness-color-border)] border-t-[var(--dcf-harness-fg-muted)]',
  visuallyHidden: 'sr-only',
  sessionTitle: 'ml-1 mr-1.5 min-w-0 flex-1 truncate',
  sessionTime:
    'shrink-0 text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)] group-hover:hidden group-focus-within:hidden group-data-[menu-open=true]:hidden [@media(pointer:coarse)]:hidden',
  overflowButton:
    'flex h-7 w-full items-center rounded-lg bg-transparent pr-3 pl-7 text-left text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchBox: 'mx-1 mt-0.5 mb-1.5 flex items-center gap-1',
  searchInput:
    'h-7 min-w-0 flex-1 rounded-md border-[0.5px] border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] focus:border-[var(--dcf-harness-alias-border-focus)] focus:ring-3 focus:ring-[var(--dcf-harness-alias-border-focus)] focus:outline-hidden',
  searchClear:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchResultHost: 'group relative flex w-full min-w-0 items-center',
  searchResultRow:
    'flex min-h-12 w-full cursor-pointer flex-col gap-0.5 rounded-lg px-2 py-1 text-left outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchResultSelected:
    'flex min-h-12 w-full cursor-pointer flex-col gap-0.5 rounded-lg bg-[var(--dcf-harness-interactive-active)] px-2 py-1 text-left outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchResultArchived:
    'flex min-h-12 w-full cursor-default flex-col gap-0.5 rounded-lg px-2 py-1 text-left text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  searchResultHeading: 'flex items-center gap-1',
  searchResultTitle: 'min-w-0 flex-1 truncate text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)]',
  searchResultMeta: 'ml-5 text-xs leading-[calc(var(--dcf-font-size)*17/14)] text-[var(--dcf-harness-fg-muted)]',
  searchEmpty: 'm-0 px-3 py-4 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg-muted)]',
  searchStatus: 'm-0 px-3 py-2.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  state: 'flex flex-1 items-center justify-center gap-2 p-4 text-sm text-[var(--dcf-harness-fg-muted)]',
  emptyState: 'border-0 bg-transparent p-2 shadow-none',
} as const satisfies IHarnessWorkspaceSessionsListTheme;
