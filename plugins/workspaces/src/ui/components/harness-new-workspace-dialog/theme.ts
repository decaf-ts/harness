/**
 * @module harness-workspaces/ui/components/harness-new-workspace-dialog/theme
 * @description Tailwind class slots of the harness new-workspace dialog.
 * @summary Holds the constants and interfaces that belong only to
 * {@link DcfHarnessNewWorkspaceDialogComponent}. Controls (inputs, select, buttons) are styled by
 * the `@decaf-ts/for-angular` kit through their own props (`color`, `fill`, `size`), so this map
 * carries only layout utilities plus the overlay and surface colours, which come from the harness
 * tokens (`var(--dcf-harness-*)`, flipped under `.dcf-palette-dark`) exactly as the rewind confirm
 * dialog (`harnessRewindConfirmTheme`) does. No slot restyles a kit control.
 */

/**
 * @description Tailwind class slots rendered by the new-workspace dialog.
 * @property {string} overlay - Full-viewport scrim in the top layer that centres the dialog.
 * @property {string} dialog - Dialog surface: width cap, height cap, padding and elevated colours.
 * @property {string} title - Dialog heading typography.
 * @property {string} hint - Muted hint and folder-picker status lines.
 * @property {string} error - Error lines (create failure, missing path, picker failure).
 * @property {string} field - Labelled field column.
 * @property {string} pathRow - Path input row with its browse action.
 * @property {string} pathInput - Growing input cell inside a row.
 * @property {string} browser - Server-side folder picker frame.
 * @property {string} browserHeader - Folder picker header row.
 * @property {string} browserPath - Folder picker path code label.
 * @property {string} browserList - Folder picker directory list with its 200 px scroll bound.
 * @property {string} browserEntry - Folder row button: start alignment and the folder name as typed
 * (`normal-case!` beats the kit button's scoped `text-transform: capitalize`, which would change the
 * name on screen).
 * @property {string} browserCreate - Folder picker create row.
 * @property {string} actions - Footer row: confirm first, then cancel, aligned to the start.
 * @interface IHarnessNewWorkspaceDialogTheme
 * @memberOf module:harness-workspaces/ui/components/harness-new-workspace-dialog/theme
 */
export interface IHarnessNewWorkspaceDialogTheme {
  readonly overlay: string;
  readonly dialog: string;
  readonly title: string;
  readonly hint: string;
  readonly error: string;
  readonly field: string;
  readonly pathRow: string;
  readonly pathInput: string;
  readonly browser: string;
  readonly browserHeader: string;
  readonly browserPath: string;
  readonly browserList: string;
  readonly browserEntry: string;
  readonly browserCreate: string;
  readonly actions: string;
}

/**
 * @description Tailwind classes consumed by the new-workspace dialog template.
 * @summary The overlay resets the UA `[popover]` box (`m-0 size-full max-h-none max-w-none
 * border-0`) so the top-layer scrim covers the whole viewport.
 * @const harnessNewWorkspaceDialogTheme
 * @type {IHarnessNewWorkspaceDialogTheme}
 * @memberOf module:harness-workspaces/ui/components/harness-new-workspace-dialog/theme
 */
export const harnessNewWorkspaceDialogTheme = {
  overlay:
    'fixed inset-0 z-[1000] m-0 flex size-full max-h-none max-w-none items-center justify-center border-0 bg-[var(--dcf-harness-alias-surface-scrim)] p-4',
  dialog:
    'flex max-h-[min(90vh,760px)] w-full max-w-[640px] flex-col gap-4 overflow-auto rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-5 text-[var(--dcf-harness-fg)] shadow-2xl outline-none',
  title: 'm-0 text-lg font-semibold',
  hint: 'm-0 text-sm text-[var(--dcf-harness-fg-muted)]',
  error: 'm-0 text-sm text-[var(--dcf-harness-color-text-danger)]',
  field: 'flex flex-col gap-1',
  pathRow: 'flex flex-wrap items-start gap-2',
  pathInput: 'min-w-0 flex-[1_1_14rem]',
  browser: 'flex flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] p-2',
  browserHeader: 'flex flex-wrap items-center gap-2',
  browserPath: 'min-w-0 flex-1 truncate text-xs',
  browserList: 'm-0 flex max-h-[200px] list-none flex-col gap-0.5 overflow-auto p-0',
  browserEntry: 'justify-start text-left normal-case!',
  browserCreate: 'flex flex-wrap items-center gap-2',
  actions: 'flex flex-wrap items-center justify-start gap-2',
} as const satisfies IHarnessNewWorkspaceDialogTheme;
