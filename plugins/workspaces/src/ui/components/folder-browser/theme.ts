/**
 * @module harness-workspaces/ui/components/folder-browser/theme
 * @description Tailwind class slots of the server-side folder browser.
 * @summary Holds the constants and interfaces that belong only to
 * {@link DcfHarnessWorkspacesFolderBrowserComponent}. Controls (inputs, buttons) are styled by
 * the `@decaf-ts/for-angular` kit through their own props (`color`, `fill`, `size`), so this map
 * carries only layout utilities plus the surface colours of the harness tokens
 * (`var(--dcf-harness-*)`, flipped under `.dcf-palette-dark`).
 */

/**
 * One directory entry shown by the folder browser, with the Git marker the server reports.
 * @interface FolderBrowserEntry
 * @memberOf module:harness-workspaces/ui/components/folder-browser/theme
 */
export interface FolderBrowserEntry {
  /** Entry basename within the listed directory. */
  readonly name: string;
  /** Filesystem entry kind. */
  readonly type: 'file' | 'directory' | 'other';
  /** Present and `true` when the directory holds a `.git` entry. */
  readonly git?: boolean;
}

/**
 * Listing returned by `GET /workspaces/picker/list`, including the home directory used to draw `~`.
 * @interface FolderBrowserListing
 * @memberOf module:harness-workspaces/ui/components/folder-browser/theme
 */
export interface FolderBrowserListing {
  /** Absolute path of the listed directory. */
  readonly path: string;
  /** Immediate child entries of `path`. */
  readonly entries: FolderBrowserEntry[];
  /** `true` when the listing was capped and more entries exist. */
  readonly truncated: boolean;
  /** Canonical home directory of the server, when it reports one. */
  readonly home?: string;
}

/**
 * @description Tailwind class slots rendered by the folder browser.
 * @property {string} browser - Folder picker frame: one bordered, rounded box.
 * @property {string} toolbar - Top line: up button, breadcrumb and the use-folder action.
 * @property {string} upButton - `normal-case!` for the kit up button.
 * @property {string} crumbs - Breadcrumb container in the monospace token font.
 * @property {string} crumb - One earlier breadcrumb button.
 * @property {string} crumbLast - Last breadcrumb button, stronger than the others.
 * @property {string} crumbSeparator - `/` between two breadcrumb parts.
 * @property {string} crumbEllipsis - `…` shown where the middle of a long path is cut.
 * @property {string} button - `normal-case!` for the browser's own buttons, which the kit capitalises
 * on every word.
 * @property {string} list - Fixed-height scrolling list of folders.
 * @property {string} state - Centred loading, empty or refused message inside the list.
 * @property {string} entryHost - Full-width host of the folder row button.
 * @property {string} entry - Whole-row folder button with hover and focus-visible states.
 * @property {string} entryIcon - Folder icon cell of a row.
 * @property {string} entryName - Folder name cell, truncating before the Git badge and chevron.
 * @property {string} gitBadge - Small outlined Git label of a repository folder.
 * @property {string} chevron - Chevron cell at the end of a row.
 * @property {string} skeletonIcon - Pulsing icon placeholder of a loading row.
 * @property {string} skeletonBar - Pulsing name placeholder of a loading row.
 * @property {string} footer - Bottom line: "New folder" or its inline create row.
 * @property {string} createRow - Inline name field with create and cancel buttons.
 * @property {string} createInput - Growing input cell of the create row.
 * @property {string} newFolder - `normal-case!` for the "New folder" button.
 * @property {string} hint - Muted loading and empty status lines.
 * @property {string} error - Folder picker failure line.
 * @property {string} notice - Note under a cut list.
 * @interface IFolderBrowserTheme
 * @memberOf module:harness-workspaces/ui/components/folder-browser/theme
 */
export interface IFolderBrowserTheme {
  readonly browser: string;
  readonly toolbar: string;
  readonly upButton: string;
  readonly crumbs: string;
  readonly crumb: string;
  readonly crumbLast: string;
  readonly crumbSeparator: string;
  readonly crumbEllipsis: string;
  readonly button: string;
  readonly list: string;
  readonly state: string;
  readonly entryHost: string;
  readonly entry: string;
  readonly entryIcon: string;
  readonly entryName: string;
  readonly gitBadge: string;
  readonly chevron: string;
  readonly skeletonIcon: string;
  readonly skeletonBar: string;
  readonly footer: string;
  readonly createRow: string;
  readonly createInput: string;
  readonly newFolder: string;
  readonly hint: string;
  readonly error: string;
  readonly notice: string;
}

/**
 * @description Tailwind classes consumed by the folder browser template.
 * @const folderBrowserTheme
 * @type {IFolderBrowserTheme}
 * @memberOf module:harness-workspaces/ui/components/folder-browser/theme
 */
export const folderBrowserTheme = {
  browser:
    'flex flex-col overflow-hidden rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-card-background)]',
  toolbar:
    'flex min-w-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-2',
  upButton: 'normal-case!',
  crumbs:
    'flex min-w-0 flex-1 items-center gap-1 overflow-hidden whitespace-nowrap font-mono text-[length:calc(var(--dcf-font-size)*12/14)] text-[var(--dcf-harness-fg-muted)]',
  crumb:
    'inline-flex shrink-0 cursor-pointer items-center rounded-sm border-0 bg-transparent px-0.5 py-0.5 normal-case! text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  crumbLast:
    'inline-flex shrink-0 cursor-pointer items-center rounded-sm border-0 bg-transparent px-0.5 py-0.5 normal-case! font-medium text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  crumbSeparator: 'shrink-0 select-none text-[var(--dcf-harness-fg-muted)]',
  crumbEllipsis: 'shrink-0 select-none px-0.5 text-[var(--dcf-harness-fg-muted)]',
  button: 'normal-case!',
  list:
    'm-0 flex h-[200px] list-none flex-col gap-0.5 overflow-y-auto p-1.5 outline-none',
  state:
    'flex h-full items-center justify-center px-3 text-center text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg-muted)]',
  entryHost: 'flex w-full min-w-0 [&>div]:flex [&>div]:min-w-0 [&>div]:flex-1',
  entry:
    'flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 text-left normal-case! text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  entryIcon: 'flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  entryName: 'min-w-0 flex-1 truncate text-[length:calc(var(--dcf-font-size)*14/14)]',
  gitBadge:
    'inline-flex h-5 shrink-0 items-center rounded-full border border-[var(--dcf-harness-color-border)] px-2 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  chevron: 'flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  skeletonIcon:
    'size-4 shrink-0 animate-pulse rounded bg-[var(--dcf-harness-interactive-hover)] motion-reduce:animate-none',
  skeletonBar:
    'h-3 w-32 max-w-[60%] animate-pulse rounded bg-[var(--dcf-harness-interactive-hover)] motion-reduce:animate-none',
  footer:
    'flex min-h-12 min-w-0 items-center gap-2 border-t border-[var(--dcf-harness-color-border)] px-3 py-2',
  createRow: 'flex min-w-0 flex-1 items-center gap-2',
  createInput: 'min-w-0 flex-1',
  newFolder: 'normal-case!',
  hint: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg-muted)]',
  error: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-color-text-danger)]',
  notice: 'm-0 px-2 py-1 text-[length:calc(var(--dcf-font-size)*12/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IFolderBrowserTheme;
