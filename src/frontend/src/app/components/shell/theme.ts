/**
 * @module components/root-shell/theme
 * @description Theme of the harness client root shell.
 * @summary Holds the library shell theme slots copied from for-angular
 * `src/lib/components/structure/shell/theme.ts` (re-sync by hand when it changes) plus the
 * harness extras: Tailwind class slots rendered on top of the copy. Every slot is a utility
 * string with its `dark:` pair; colors come from the library palette.
 * The grid has explicit tracks read from custom properties that the shell computes from the
 * region models (Tailwind drops `grid-template-areas` in this pipeline, so regions place
 * themselves with `[grid-column]`/`[grid-row]` utilities in their own themes):
 * columns `--rs-dock-left` (right sidebar docked left),
 * `minmax(--rs-center-min, 1fr)` (center column), `--rs-dock-right` (right sidebar docked right);
 * rows `--rs-dock-top`, top, header, main, bottom, `--rs-dock-bottom`, `--rs-footer`.
 */

/**
 * @description Class map describing the layout contract of the shell component.
 * @summary Copied from for-angular `src/lib/components/structure/shell/theme.ts`. The content
 * column carries `shell` (or `shell` + `shellFull` when the menu is hidden), the header and
 * outlet wrappers carry `header` and `content`.
 * @property {string} shell - Content column transition for the desktop rail margin.
 * @property {string} shellFull - Desktop rail margin reset when the menu is hidden or fixed.
 * @property {string} header - Shared header row on top of the content column.
 * @property {string} content - Positioned wrapper the `ion-router-outlet` fills.
 * @interface IShellTheme
 * @memberOf module:components/root-shell/theme
 */
export interface IShellTheme {
  readonly shell: string;
  readonly shellFull: string;
  readonly header: string;
  readonly content: string;
}

/**
 * @description Theme of the shell component.
 * @summary Written with `as const satisfies IShellTheme` so the literal class strings survive
 * while the compiler checks the slot set against the interface.
 * @const shellTheme
 * @type {IShellTheme}
 * @memberOf module:components/root-shell/theme
 */
export const shellTheme = {
  shell: 'min-[1200px]:transition-[margin-left] min-[1200px]:duration-300 min-[1200px]:ease-[cubic-bezier(0.4,0,0.2,1)]',
  shellFull: 'min-[1200px]:ml-0',
  header: 'col-start-2 row-start-3 min-w-0',
  content: 'relative h-full w-full overflow-hidden',
} as const satisfies IShellTheme;

/**
 * @description Stable content id shared by the split pane, the imenu and the outlet wrapper.
 * @summary The shell is the routed layout, instantiated once per application; the fixed id
 * keeps the split-pane contract (`contentId` on the pane, the imenu and the content element)
 * consistent without caller configuration.
 * @const SHELL_CONTENT_ID
 * @type {string}
 * @memberOf module:components/root-shell/theme
 */
export const SHELL_CONTENT_ID = 'dcf-shell-main';

/**
 * @description Tailwind class slots rendered by the root shell.
 * @property {string} root - Shell root: full-viewport grid, page surface and the tracks.
 * @property {string} backdrop - Narrow drawer dismiss layer.
 * @property {string} menuHeaderStack - Menu header column: brand row above a page left part.
 * @property {string} menuHeaderStackRail - Menu header column in the 48px rail, filling the library header inner width without horizontal overflow.
 * @property {string} menuHeaderRow - Brand row: icon logo, actions area and pin button in one row.
 * @property {string} menuHeaderRowRail - Brand row in the 48px rail: icon logo above the actions and the pin button, no overlap.
 * @property {string} menuActions - Expanded actions area between the icon logo and the pin button.
 * @property {string} menuActionsRail - Collapsed rail actions area stacked between the icon logo and the pin button.
 * @property {string} menuPinButton - Collapse/pin button, same look as the library imenu button; no colour transition, so the palette swaps with the sidebar in the same frame.
 * @property {string} menuPinButtonRail - Collapse/pin button in the 48px rail, sized to fit the inner rail width without overflow.
 * @property {string} expandSidebarButton - Icon-only button at the top-left of the content shown while the collapsed sidebar is hidden.
 * @interface IRootShellTheme
 * @memberOf module:components/root-shell/theme
 */
export interface IRootShellTheme {
  readonly root: string;
  readonly backdrop: string;
  readonly menuHeaderStack: string;
  readonly menuHeaderStackRail: string;
  readonly menuHeaderRow: string;
  readonly menuHeaderRowRail: string;
  readonly menuActions: string;
  readonly menuActionsRail: string;
  readonly menuPinButton: string;
  readonly menuPinButtonRail: string;
  readonly expandSidebarButton: string;
}

/**
 * @description Theme of the harness client root shell.
 * @const rootShellTheme
 * @type {IRootShellTheme}
 * @memberOf module:components/root-shell/theme
 */
export const rootShellTheme = {
  root: 'relative grid min-w-0 flex-1 h-dvh max-h-dvh overflow-hidden bg-gray-50 text-gray-900 [grid-template-columns:var(--rs-dock-left,0px)_minmax(var(--rs-center-min,0px),1fr)_var(--rs-dock-right,0px)] [grid-template-rows:var(--rs-dock-top,0px)_auto_auto_minmax(0,1fr)_auto_var(--rs-dock-bottom,0px)_var(--rs-footer,0px)] dark:bg-gray-950 dark:text-white',
  backdrop: 'fixed inset-0 z-[999] bg-black/40',
  menuHeaderStack: 'flex w-full min-w-0 flex-col gap-3',
  menuHeaderStackRail: 'flex -mx-1 min-w-0 flex-col gap-3',
  menuHeaderRow: 'flex w-full min-w-0 items-center gap-2',
  menuHeaderRowRail: 'flex w-full min-w-0 flex-col items-center justify-center gap-1',
  menuActions: 'flex min-w-0 flex-1 items-center',
  menuActionsRail: 'flex items-center justify-center',
  menuPinButton:
    'relative flex shrink-0 items-center gap-3 rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300',
  menuPinButtonRail:
    'relative flex size-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300',
  expandSidebarButton:
    'absolute left-3 top-3 z-20 inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 shadow-theme-xs hover:bg-gray-50 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-white/[0.06] dark:hover:text-white dark:focus-visible:outline-primary-400',
} as const satisfies IRootShellTheme;
