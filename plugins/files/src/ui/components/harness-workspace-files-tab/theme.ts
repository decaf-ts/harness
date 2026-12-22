/**
 * @module harness-ui/workspaces/harness-workspace-files-tab/theme
 * @description Tailwind class slots of the harness workspace files tab.
 * @summary Holds the class strings rendered by {@link HarnessWorkspaceFilesTab}. Every slot is a
 * plain Tailwind class string; a colour utility carries its `dark:` counterpart in the same
 * string, and every colour comes from the library palette. There is no off-palette hex, no
 * `color-mix` literal and no alias-variable fallback. The directory marker repeats every base
 * class of `entry` and adds the directory weight, so the template applies
 * exactly one slot per entry button.
 */

/**
 * @description Tailwind class slots rendered by the harness workspace files tab.
 * @summary Colours come from the palette (`gray-*`, `white`, `primary-*` and `error-*`); muted
 * text uses `text-[var(--dcf-harness-fg-muted)]`, surfaces use `bg-[var(--dcf-harness-bg)]`
 * and borders use `border-[var(--dcf-harness-color-border)]`. The measured geometry stays exact:
 * a 30 px up box, a 34 px minimum entry height, a 32 px retry height, a 2 px list gap, 0.5 rem
 * root gap and padding, 0.82 rem state text, 0.72/0.75 rem path text and a 60 % preview cap.
 * @property {string} root - Root layout, gap, padding and base text palette.
 * @property {string} header - Header row with the current path and the up control.
 * @property {string} path - Current path label (0.75 rem, muted, wrapped at any character).
 * @property {string} up - Up and preview-close icon button (30 px box, bordered, focus ring).
 * @property {string} list - Entry list (column, 2 px gap, reset margins, scrollable).
 * @property {string} entry - One directory or file entry button (34 px minimum, left aligned).
 * @property {string} entryDirectory - Directory entry, repeating `entry` and adding the medium
 * weight.
 * @property {string} state - Status message (0.82 rem, muted).
 * @property {string} stateError - Error block (0.82 rem, error tone).
 * @property {string} retry - Retry button (32 px minimum, bordered, focus ring).
 * @property {string} preview - Inline preview section (60 % cap, top border, surface).
 * @property {string} previewHeader - Preview header row with the path and the close control.
 * @property {string} previewPath - Preview path label (0.72 rem, ellipsis, muted, single line).
 * @interface IHarnessWorkspaceFilesTabTheme
 * @memberOf module:harness-ui/workspaces/harness-workspace-files-tab/theme
 */
export interface IHarnessWorkspaceFilesTabTheme {
  readonly root: string;
  readonly header: string;
  readonly path: string;
  readonly up: string;
  readonly list: string;
  readonly entry: string;
  readonly entryDirectory: string;
  readonly state: string;
  readonly stateError: string;
  readonly retry: string;
  readonly preview: string;
  readonly previewHeader: string;
  readonly previewPath: string;
}

/**
 * @description Theme of the harness workspace files tab.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces
 * that every slot of {@link IHarnessWorkspaceFilesTabTheme} is covered.
 * @const harnessWorkspaceFilesTabTheme
 * @type {IHarnessWorkspaceFilesTabTheme}
 * @memberOf module:harness-ui/workspaces/harness-workspace-files-tab/theme
 */
export const harnessWorkspaceFilesTabTheme = {
  root: 'dcf-harness-workspace-files flex min-h-0 flex-col gap-2 p-2 text-[var(--dcf-harness-fg)]',
  header: 'flex items-center justify-between gap-2',
  path: 'break-all text-[0.75rem] text-[var(--dcf-harness-fg-muted)]',
  up: 'h-[30px] w-[30px] flex-none cursor-pointer rounded-[0.5rem] border border-[var(--dcf-harness-color-border)] bg-transparent text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  list: 'm-0 flex list-none flex-col gap-[2px] overflow-auto p-0',
  entry:
    'flex min-h-[34px] w-full cursor-pointer items-center gap-[0.4rem] rounded-[0.5rem] border-0 bg-transparent px-2 py-[0.3rem] text-left font-[inherit] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  entryDirectory:
    'flex min-h-[34px] w-full cursor-pointer items-center gap-[0.4rem] rounded-[0.5rem] border-0 bg-transparent px-2 py-[0.3rem] text-left font-[inherit] font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  state: 'm-0 text-[0.82rem] text-[var(--dcf-harness-fg-muted)]',
  stateError: 'm-0 text-[0.82rem] text-[var(--dcf-harness-color-text-danger)]',
  retry:
    'mt-2 min-h-[32px] cursor-pointer rounded-[0.625rem] border border-[var(--dcf-harness-color-border)] bg-transparent px-3 py-0 font-[inherit] text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  preview:
    'flex max-h-[60%] min-h-0 flex-col gap-2 border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] pt-2',
  previewHeader: 'flex items-center justify-between gap-2',
  previewPath:
    'min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[0.72rem] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IHarnessWorkspaceFilesTabTheme;
