import { openWithButtonTheme } from '@harness/ui';

/**
 * @module harness-files/ui/components/tab/theme
 * @description Tailwind class slots of the harness workspace files tab.
 * @summary Holds the class strings rendered by {@link HarnessWorkspaceFilesTab}.
 * Every slot is a plain Tailwind class string; colour utilities use the harness
 * tokens from `src/ui/harness/styles/tokens.css` and carry their `dark:` pair in
 * the same string. The 22 px nested indent, the `5px 10px` row padding, the
 * 6 px icon-label gap, the ellipsis label and the active fill are fixed
 * measurements carried by the criteria (AC 6, AC 30).
 */
export interface IHarnessWorkspaceFilesTabTheme {
  readonly root: string;
  readonly header: string;
  readonly headerActions: string;
  readonly tooltipHost: string;
  readonly iconButton: string;
  readonly alert: string;
  readonly status: string;
  readonly searchField: string;
  readonly settingsPanel: string;
  readonly settingsHeader: string;
  readonly settingsTitle: string;
  readonly settingsAddRow: string;
  readonly settingsAddButton: string;
  readonly settingsError: string;
  readonly settingsList: string;
  readonly settingsRow: string;
  readonly settingsCheck: string;
  readonly restoreButton: string;
  readonly body: string;
  readonly treePane: string;
  readonly treePaneAlone: string;
  readonly treePaneSide: string;
  readonly treePaneCover: string;
  readonly treeToolbar: string;
  readonly state: string;
  readonly searchResults: string;
  readonly resultsLine: string;
  readonly stateError: string;
  readonly retryButton: string;
  readonly searchEmpty: string;
  readonly filterHint: string;
  readonly treeList: string;
  readonly treeSublist: string;
  readonly treeItem: string;
  readonly appButton: string;
  readonly appRow: string;
  readonly copied: string;
  readonly chatButton: string;
  readonly rowWrap: string;
  readonly rowHost: string;
  readonly menuDanger: string;
  readonly fileActions: string;
  readonly pagedBar: string;
  readonly fileFrame: string;
  readonly rowDrop: string;
  readonly uploadLine: string;
  readonly nameRow: string;
  readonly nameField: string;
  readonly alertText: string;
  readonly linkMark: string;
  readonly chevronOpen: string;
  readonly chevron: string;
  readonly rootRow: string;
  readonly srOnly: string;
  readonly invisible: string;
  readonly sortMenuHost: string;
  readonly row: string;
  readonly rowActive: string;
  readonly rowDisabled: string;
  readonly rowHidden: string;
  readonly rowIcon: string;
  readonly rowLabel: string;
  readonly rowMark: string;
  readonly levelState: string;
  readonly levelNote: string;
  readonly levelError: string;
  readonly separator: string;
  readonly filePane: string;
  readonly fileHeader: string;
  readonly filePath: string;
  readonly fileBody: string;
  readonly menuHost: string;
  readonly menuPanel: string;
  readonly menuItem: string;
  readonly menuRow: string;
  readonly menuLabel: string;
  readonly menuSeparator: string;
}

export const harnessWorkspaceFilesTabTheme = {
  root: 'dcf-harness-workspace-files flex h-full min-h-0 flex-col bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] dark:bg-[var(--dcf-harness-bg)] dark:text-[var(--dcf-harness-fg)]',
  header:
    'flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1.5 dark:border-[var(--dcf-harness-color-border)]',
  headerActions: 'flex shrink-0 items-center gap-1',
  tooltipHost: 'inline-flex',
  iconButton:
    'inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50 dark:text-[var(--dcf-harness-fg-muted)] dark:hover:bg-[var(--dcf-harness-interactive-hover)] dark:hover:text-[var(--dcf-harness-fg)]',
  alert:
    'flex items-center gap-2 m-0 shrink-0 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-2 py-1 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-[var(--dcf-harness-color-text-danger)] dark:border-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-bg-2)] dark:text-[var(--dcf-harness-color-text-danger)]',
  status:
    'm-0 shrink-0 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-2 py-1 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-[var(--dcf-harness-fg-muted)] dark:border-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-bg-2)] dark:text-[var(--dcf-harness-fg-muted)]',
  searchField: 'min-w-48 flex-1',
  settingsPanel:
    'flex max-h-[60%] shrink-0 flex-col gap-2 overflow-auto border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-2 text-[length:calc(var(--dcf-font-size)*12.8/14)] dark:border-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-bg-1)]',
  settingsHeader: 'flex items-center justify-between gap-2',
  settingsTitle: 'text-[length:calc(var(--dcf-font-size)*13.12/14)] font-medium text-[var(--dcf-harness-fg)] dark:text-[var(--dcf-harness-fg)]',
  settingsAddRow: 'flex items-center gap-2',
  settingsAddButton:
    'inline-flex h-8 cursor-pointer items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-3 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] dark:border-[var(--dcf-harness-color-border)] dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  settingsError:
    'm-0 text-[length:calc(var(--dcf-font-size)*12.16/14)] text-[var(--dcf-harness-color-text-danger)] dark:text-[var(--dcf-harness-color-text-danger)]',
  settingsList: 'm-0 flex list-none flex-col gap-1 p-0',
  settingsRow: 'flex items-center justify-between gap-2',
  settingsCheck: 'flex items-center',
  restoreButton:
    'inline-flex cursor-pointer items-center justify-center self-start rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-1 text-[length:calc(var(--dcf-font-size)*12.16/14)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] dark:border-[var(--dcf-harness-color-border)] dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  body: 'relative flex min-h-0 flex-1 overflow-hidden',
  treePane:
    'flex min-h-0 min-w-0 flex-col border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] dark:border-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-bg)]',
  treePaneAlone: 'relative min-w-0 flex-1',
  treePaneSide: 'relative order-last flex-none border-l',
  treePaneCover: 'absolute inset-0 z-20',
  treeToolbar: 'flex shrink-0 items-center justify-end gap-1 px-2 py-1',
  state:
    'm-0 px-[10px] py-[5px] text-[length:calc(var(--dcf-font-size)*13.12/14)] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  searchResults: 'flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto',
  resultsLine:
    'm-0 px-[10px] py-[5px] text-[length:calc(var(--dcf-font-size)*12.48/14)] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  stateError:
    'm-0 flex flex-col items-start gap-1 px-[10px] py-[5px] text-[length:calc(var(--dcf-font-size)*13.12/14)] text-[var(--dcf-harness-color-text-danger)] dark:text-[var(--dcf-harness-color-text-danger)]',
  retryButton:
    'inline-flex min-h-[30px] cursor-pointer items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-0 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] dark:border-[var(--dcf-harness-color-border)] dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  searchEmpty: 'flex flex-col gap-1',
  filterHint:
    'm-0 flex items-center gap-1 px-[10px] py-[5px] text-[length:calc(var(--dcf-font-size)*12.16/14)] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  treeList: 'm-0 flex min-h-0 min-w-0 flex-1 list-none flex-col gap-[1px] overflow-x-hidden overflow-y-auto p-0 [container-type:inline-size]',
  treeSublist: 'm-0 min-w-0 list-none p-0',
  sortMenuHost: 'absolute right-2 top-10 z-30',
  invisible: 'invisible',
  srOnly: 'sr-only',
  rootRow: 'group flex h-7 w-full min-w-0 shrink-0 items-center gap-1.5 pr-2 pl-1.5 text-sm font-semibold text-gray-900 dark:text-gray-100',
  chevron: 'inline-flex w-3 shrink-0 items-center justify-center',
  chevronOpen: 'rotate-90',
  alertText: 'min-w-0 flex-1',
  rowWrap: 'group flex min-w-0 items-center hover:bg-[var(--dcf-harness-interactive-hover)] [container-type:inline-size]',
  rowHost: 'flex min-w-0 flex-1 overflow-hidden [&>div]:flex [&>div]:min-w-0 [&>div]:w-full',
  nameRow: 'flex min-h-7 flex-wrap items-center gap-1 pr-2 pl-[min(calc(var(--dcf-files-level,0)*22px_+_6px),calc(100cqw_-_168px))]',
  nameField:
    'min-w-0 flex-1 rounded border border-[var(--dcf-harness-alias-border-focus)] bg-[var(--dcf-harness-bg)] px-1 py-0.5 text-sm text-gray-900 dark:text-gray-100',
  rowDrop: 'outline-2 outline-solid outline-offset-[-2px] outline-[var(--dcf-harness-alias-border-focus)]',
  uploadLine: 'm-0 flex shrink-0 items-center gap-2 px-2 py-1 text-xs text-gray-700 dark:text-gray-300',
  fileActions: 'flex justify-center gap-2 p-2',
  pagedBar: 'flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs',
  fileFrame: 'h-full min-h-0 w-full flex-1 border-0',
  menuDanger: 'text-[var(--dcf-harness-color-text-danger)]! dark:text-[var(--dcf-harness-color-text-danger)]!',
  chatButton:
    'mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-gray-600 opacity-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100 dark:text-gray-300',
  copied: 'mr-2 shrink-0 text-xs text-gray-600 dark:text-gray-300',
  appRow: 'flex items-center gap-1',
  appButton:
    'flex min-h-7 min-w-0 flex-1 cursor-pointer items-center truncate rounded border-0 bg-transparent px-2 text-left text-sm text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] dark:text-[var(--dcf-harness-fg)]',
  linkMark: 'ml-auto shrink-0 text-gray-500 dark:text-gray-400',
  treeItem: 'm-0 min-w-0 p-0',
  // Indent: level * 22 + 6 px, capped at the row width (100cqw, the rowWrap
  // container; the nameRow resolves against the treeList container) minus
  // 168 px: chevron 12 + gaps 18 + icon 16 + link mark 14 + chat button 28 +
  // right padding 8 + 72 px minimum name (about 8 characters and the ellipsis).
  row: 'text-sm flex h-7 w-full min-w-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent pr-2 pl-[min(calc(var(--dcf-files-level,0)*22px_+_6px),calc(100cqw_-_168px))] text-left font-[inherit] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)] dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  rowActive:
    'bg-[var(--dcf-harness-interactive-active)] dark:bg-[var(--dcf-harness-interactive-active)]',
  rowDisabled: 'cursor-not-allowed opacity-60',
  rowHidden: 'text-[var(--dcf-harness-fg-muted)] opacity-70 dark:text-[var(--dcf-harness-fg-muted)]',
  rowIcon: 'shrink-0',
  rowLabel: 'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-left',
  rowMark:
    'rounded-[2px] bg-[color-mix(in_oklch,var(--dcf-harness-color-primary)_12%,transparent)] px-0 text-[var(--dcf-harness-fg)] dark:bg-[color-mix(in_oklch,var(--dcf-harness-color-primary)_16%,transparent)] dark:text-[var(--dcf-harness-fg)]',
  levelState:
    'm-0 list-none px-[10px] py-[5px] text-[length:calc(var(--dcf-font-size)*12.48/14)] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  levelNote:
    'm-0 list-none px-[10px] py-[5px] text-[length:calc(var(--dcf-font-size)*12.16/14)] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  levelError:
    'm-0 list-none px-[10px] py-[5px] text-[length:calc(var(--dcf-font-size)*12.48/14)] text-[var(--dcf-harness-color-text-danger)] dark:text-[var(--dcf-harness-color-text-danger)]',
  separator:
    'absolute inset-y-0 z-30 w-[6px] -translate-x-1/2 cursor-col-resize touch-none border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  filePane:
    'flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--dcf-harness-bg)] dark:bg-[var(--dcf-harness-bg)]',
  fileHeader:
    'flex min-w-0 shrink-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1.5 dark:border-[var(--dcf-harness-color-border)]',
  filePath:
    'min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs text-gray-700 hover:border-[var(--dcf-harness-color-border)] focus:border-[var(--dcf-harness-alias-border-focus)] focus:outline-none dark:text-gray-200',
  fileBody: 'flex min-h-0 flex-1 flex-col overflow-auto',
  menuHost: 'fixed z-50',
  // The menus of the tab look like the Open with menu; only its placement differs.
  menuPanel: openWithButtonTheme.panel
    .replace('absolute top-full right-0 z-40 mt-1 ', '')
    // A row menu has more items than the list of applications.
    .replace('max-h-80', 'max-h-[calc(100dvh-1rem)]'),
  menuItem: openWithButtonTheme.item,
  menuRow: 'flex w-full items-center gap-2',
  menuLabel: openWithButtonTheme.itemLabel,
  menuSeparator: openWithButtonTheme.divider,
} as const satisfies IHarnessWorkspaceFilesTabTheme;
