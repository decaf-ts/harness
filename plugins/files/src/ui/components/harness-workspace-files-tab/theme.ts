/**
 * @module harness-files/ui/components/harness-workspace-files-tab/theme
 * @description Tailwind class slots of the harness workspace files tab.
 * @summary Holds the class strings rendered by {@link HarnessWorkspaceFilesTab}.
 * Every slot is a plain Tailwind class string; colour utilities use the harness
 * tokens from `src/ui/harness/styles/tokens.css` and carry their `dark:` pair in
 * the same string. The 22 px nested indent, the `5px 10px` row padding, the
 * 6 px icon-label gap, the ellipsis label and the active fill match the dsh
 * measurements carried by the criteria (AC 6, AC 30).
 */
export interface IHarnessWorkspaceFilesTabTheme {
  readonly root: string;
  readonly header: string;
  readonly headerPathWrap: string;
  readonly pathPrefix: string;
  readonly pathLeaf: string;
  readonly headerActions: string;
  readonly tooltipHost: string;
  readonly iconButton: string;
  readonly alert: string;
  readonly status: string;
  readonly searchRow: string;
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
  readonly treePanePush: string;
  readonly treePaneOverlay: string;
  readonly treePaneFill: string;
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
    'flex min-w-0 shrink-0 items-center justify-between gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1.5 dark:border-[var(--dcf-harness-color-border)]',
  headerPathWrap: 'flex min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap text-[0.78rem]',
  pathPrefix:
    'min-w-0 truncate text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  pathLeaf:
    'shrink-0 font-medium text-[var(--dcf-harness-fg)] dark:text-[var(--dcf-harness-fg)]',
  headerActions: 'flex shrink-0 items-center gap-1',
  tooltipHost: 'inline-flex',
  iconButton:
    'inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50 dark:text-[var(--dcf-harness-fg-muted)] dark:hover:bg-[var(--dcf-harness-interactive-hover)] dark:hover:text-[var(--dcf-harness-fg)]',
  alert:
    'm-0 shrink-0 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-2 py-1 text-[0.78rem] text-[var(--dcf-harness-color-text-danger)] dark:border-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-bg-2)] dark:text-[var(--dcf-harness-color-text-danger)]',
  status:
    'm-0 shrink-0 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-2 py-1 text-[0.78rem] text-[var(--dcf-harness-fg-muted)] dark:border-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-bg-2)] dark:text-[var(--dcf-harness-fg-muted)]',
  searchRow:
    'flex shrink-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1.5 dark:border-[var(--dcf-harness-color-border)]',
  searchField: 'min-w-0 flex-1',
  settingsPanel:
    'flex max-h-[60%] shrink-0 flex-col gap-2 overflow-auto border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-2 text-[0.8rem] dark:border-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-bg-1)]',
  settingsHeader: 'flex items-center justify-between gap-2',
  settingsTitle: 'text-[0.82rem] font-medium text-[var(--dcf-harness-fg)] dark:text-[var(--dcf-harness-fg)]',
  settingsAddRow: 'flex items-center gap-2',
  settingsAddButton:
    'inline-flex h-8 cursor-pointer items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-3 text-[0.78rem] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] dark:border-[var(--dcf-harness-color-border)] dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  settingsError:
    'm-0 text-[0.76rem] text-[var(--dcf-harness-color-text-danger)] dark:text-[var(--dcf-harness-color-text-danger)]',
  settingsList: 'm-0 flex list-none flex-col gap-1 p-0',
  settingsRow: 'flex items-center justify-between gap-2',
  settingsCheck: 'flex items-center',
  restoreButton:
    'inline-flex cursor-pointer items-center justify-center self-start rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-1 text-[0.76rem] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] dark:border-[var(--dcf-harness-color-border)] dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  body: 'relative flex min-h-0 flex-1 overflow-hidden',
  treePane:
    'flex min-h-0 flex-col border-r border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] dark:border-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-bg)]',
  treePanePush: 'relative flex-none',
  treePaneOverlay: 'absolute inset-y-0 left-0 z-20',
  treePaneFill: 'absolute inset-0 z-20',
  treeToolbar: 'flex shrink-0 items-center justify-end gap-1 px-2 py-1',
  state:
    'm-0 px-[10px] py-[5px] text-[0.82rem] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  searchResults: 'flex min-h-0 flex-1 flex-col overflow-auto',
  resultsLine:
    'm-0 px-[10px] py-[5px] text-[0.78rem] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  stateError:
    'm-0 flex flex-col items-start gap-1 px-[10px] py-[5px] text-[0.82rem] text-[var(--dcf-harness-color-text-danger)] dark:text-[var(--dcf-harness-color-text-danger)]',
  retryButton:
    'inline-flex min-h-[30px] cursor-pointer items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-0 text-[0.78rem] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] dark:border-[var(--dcf-harness-color-border)] dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  searchEmpty: 'flex flex-col gap-1',
  filterHint:
    'm-0 flex items-center gap-1 px-[10px] py-[5px] text-[0.76rem] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  treeList: 'm-0 flex min-h-0 flex-1 list-none flex-col gap-[1px] overflow-auto p-0',
  treeSublist: 'm-0 list-none p-0 pl-[22px]',
  treeItem: 'm-0 p-0',
  row: 'flex min-h-[30px] w-full min-w-0 cursor-pointer items-center gap-[6px] border-0 bg-transparent px-[10px] py-[5px] text-left font-[inherit] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)] dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  rowActive:
    'bg-[var(--dcf-harness-interactive-active)] dark:bg-[var(--dcf-harness-interactive-active)]',
  rowDisabled: 'cursor-not-allowed opacity-60',
  rowHidden: 'text-[var(--dcf-harness-fg-muted)] opacity-70 dark:text-[var(--dcf-harness-fg-muted)]',
  rowIcon: 'shrink-0 text-current',
  rowLabel: 'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-left',
  rowMark:
    'rounded-[2px] bg-[var(--dcf-harness-color-primary-tint)] px-0 text-[var(--dcf-harness-fg)] dark:bg-[var(--dcf-harness-color-primary-tint)] dark:text-[var(--dcf-harness-fg)]',
  levelState:
    'm-0 list-none px-[10px] py-[5px] text-[0.78rem] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  levelNote:
    'm-0 list-none px-[10px] py-[5px] text-[0.76rem] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  levelError:
    'm-0 list-none px-[10px] py-[5px] text-[0.78rem] text-[var(--dcf-harness-color-text-danger)] dark:text-[var(--dcf-harness-color-text-danger)]',
  separator:
    'absolute inset-y-0 z-30 w-[6px] -translate-x-1/2 cursor-col-resize touch-none border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  filePane:
    'flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--dcf-harness-bg)] dark:bg-[var(--dcf-harness-bg)]',
  fileHeader:
    'flex min-w-0 shrink-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1.5 dark:border-[var(--dcf-harness-color-border)]',
  filePath:
    'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[0.76rem] text-[var(--dcf-harness-fg-muted)] dark:text-[var(--dcf-harness-fg-muted)]',
  fileBody: 'flex min-h-0 flex-1 flex-col overflow-auto',
  menuHost: 'contents',
  menuPanel:
    'fixed z-50 flex w-56 flex-col gap-0.5 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[0.8rem] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)] dark:border-[var(--dcf-harness-color-border-overlay)] dark:bg-[var(--dcf-harness-color-bg-elevated)] dark:text-[var(--dcf-harness-fg)]',
  menuItem:
    'w-full cursor-pointer rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-[0.8rem] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] disabled:cursor-not-allowed disabled:opacity-50 dark:text-[var(--dcf-harness-fg)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  menuRow: 'flex w-full items-center gap-2',
  menuLabel: 'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap',
  menuSeparator: 'my-1 h-px w-full bg-[var(--dcf-harness-color-border)] dark:bg-[var(--dcf-harness-color-border)]',
} as const satisfies IHarnessWorkspaceFilesTabTheme;
