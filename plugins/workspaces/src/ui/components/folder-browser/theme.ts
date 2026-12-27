/**
 * @module harness-workspaces/ui/components/folder-browser/theme
 * @description Tailwind class slots of the server-side folder browser.
 * @summary Holds the constants and interfaces that belong only to
 * {@link DcfHarnessWorkspacesFolderBrowserComponent}. Controls (inputs, buttons) are styled by
 * the `@decaf-ts/for-angular` kit through their own props (`color`, `fill`, `size`), so this map
 * carries only layout utilities plus the surface colours of the harness tokens
 * (`var(--dcf-harness-*)`, flipped under `.dcf-palette-dark`). Extracted unchanged from the
 * new-workspace dialog so that dialog draws the same browser it did before.
 */

/**
 * @description Tailwind class slots rendered by the folder browser.
 * @property {string} browser - Server-side folder picker frame.
 * @property {string} browserHeader - Folder picker header row.
 * @property {string} browserPath - Folder picker path code label.
 * @property {string} browserList - Folder picker directory list with its 200 px scroll bound.
 * @property {string} browserEntry - Folder row button: start alignment and the folder name as typed
 * (`normal-case!` beats the kit button's scoped `text-transform: capitalize`, which would change the
 * name on screen).
 * @property {string} button - `normal-case!` for the browser's own buttons, which the kit capitalises
 * on every word.
 * @property {string} browserCreate - Folder picker create row.
 * @property {string} browserCreateInput - Growing input cell of the create row.
 * @property {string} hint - Muted loading and empty status lines.
 * @property {string} error - Folder picker failure line.
 * @interface IFolderBrowserTheme
 * @memberOf module:harness-workspaces/ui/components/folder-browser/theme
 */
export interface IFolderBrowserTheme {
  readonly browser: string;
  readonly browserHeader: string;
  readonly browserPath: string;
  readonly browserList: string;
  readonly browserEntry: string;
  readonly button: string;
  readonly browserCreate: string;
  readonly browserCreateInput: string;
  readonly hint: string;
  readonly error: string;
}

/**
 * @description Tailwind classes consumed by the folder browser template.
 * @const folderBrowserTheme
 * @type {IFolderBrowserTheme}
 * @memberOf module:harness-workspaces/ui/components/folder-browser/theme
 */
export const folderBrowserTheme = {
  browser: 'flex flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] p-2',
  browserHeader: 'flex flex-wrap items-center gap-2',
  browserPath: 'min-w-0 flex-1 truncate text-xs',
  browserList: 'm-0 flex max-h-[200px] list-none flex-col gap-0.5 overflow-auto p-0',
  browserEntry: 'justify-start text-left normal-case!',
  button: 'normal-case!',
  browserCreate: 'flex flex-wrap items-center gap-2',
  browserCreateInput: 'min-w-0 flex-[1_1_14rem]',
  hint: 'm-0 text-sm text-[var(--dcf-harness-fg-muted)]',
  error: 'm-0 text-sm text-[var(--dcf-harness-color-text-danger)]',
} as const satisfies IFolderBrowserTheme;
