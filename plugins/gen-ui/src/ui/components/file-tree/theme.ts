/**
 * @module gen-ui/components/file-tree/theme
 * @description Tailwind class slots of the GenUI file tree.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiFileTreeComponent}. The row, the chevron, the
 * icon, the label and the lists repeat the tree of the Files tab
 * (`plugins/files/src/ui/components/tab/theme.ts`), so the two trees look the same: 28 px rows, 22 px of indent per
 * level, an ellipsis on long names. Colours are the harness tokens, with their `dark:` pair in the same string.
 */

/**
 * @description Tailwind class slots rendered by the GenUI file tree.
 * @summary One slot per element of the tree; a folder and a file share `row`.
 * @property {string} root - Root list, joined with `className`.
 * @property {string} sublist - List of the children of an open folder.
 * @property {string} item - List item of one entry.
 * @property {string} rowWrap - Line that paints the hover over the whole width.
 * @property {string} rowHost - Host of the folder button; stretches the button and lets its name shrink.
 * @property {string} row - Row of a folder or a file; the indent reads `--dcf-genui-tree-level`.
 * @property {string} rowFolder - Pointer and focus outline of a folder row.
 * @property {string} chevron - Seat of the chevron, kept empty on a file so that the names line up.
 * @property {string} chevronOpen - Rotation of the chevron of an open folder.
 * @property {string} rowIcon - Folder or file icon.
 * @property {string} rowLabel - Name, cut with an ellipsis.
 * @interface IGenuiFileTreeTheme
 * @memberOf module:gen-ui/components/file-tree/theme
 */
export interface IGenuiFileTreeTheme {
  readonly root: string;
  readonly sublist: string;
  readonly item: string;
  readonly rowWrap: string;
  readonly rowHost: string;
  readonly row: string;
  readonly rowFolder: string;
  readonly chevron: string;
  readonly chevronOpen: string;
  readonly rowIcon: string;
  readonly rowLabel: string;
}

/**
 * @description Theme of the GenUI file tree.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that every slot of
 * {@link IGenuiFileTreeTheme} is covered.
 * @const genuiFileTreeTheme
 * @type {IGenuiFileTreeTheme}
 * @memberOf module:gen-ui/components/file-tree/theme
 */
export const genuiFileTreeTheme = {
  root: 'dcf-genui-file-tree m-0 flex min-w-0 list-none flex-col gap-[1px] p-0',
  sublist: 'm-0 list-none p-0',
  item: 'm-0 p-0',
  rowWrap:
    'flex min-w-0 items-center hover:bg-[var(--dcf-harness-interactive-hover)] dark:hover:bg-[var(--dcf-harness-interactive-hover)]',
  rowHost: 'flex min-w-0 flex-1 [&>div]:flex [&>div]:min-w-0 [&>div]:flex-1',
  row: 'text-sm flex h-7 w-full min-w-0 items-center gap-1.5 border-0 bg-transparent pr-2 pl-[calc(var(--dcf-genui-tree-level,0)*22px+6px)] text-left font-[inherit] text-[var(--dcf-harness-fg)] dark:text-[var(--dcf-harness-fg)]',
  rowFolder:
    'cursor-pointer focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  chevron: 'inline-flex w-3 shrink-0 items-center justify-center',
  chevronOpen: 'rotate-90',
  rowIcon: 'shrink-0 text-current',
  rowLabel: 'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-left',
} as const satisfies IGenuiFileTreeTheme;
