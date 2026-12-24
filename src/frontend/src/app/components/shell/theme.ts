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
 * @description Content width shared by the header and the settings page.
 * @summary Size of `ngx-decaf-container`; `small` is 900px.
 * @const SHELL_CONTENT_SIZE
 * @type {'small'}
 * @memberOf module:components/root-shell/theme
 */
export const SHELL_CONTENT_SIZE = 'small';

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
 * @property {string} menuHeaderStack - Menu header column: logo row, own-line actions row and the page-left header below.
 * @property {string} menuHeaderStackRail - Menu header column in the 48px rail: 36px logo/toggle slot with the actions 4px below, centred on the rail axis.
 * @property {string} menuHeaderRow - Brand row: icon logo at the start and the pin button at the row end.
 * @property {string} menuHeaderRowRail - Brand row in the 48px rail: centred wrapper for the logo/toggle slot.
 * @property {string} menuRailBrand - Collapsed rail logo slot: 36px group wrapper holding the 24px logo and the overlaid pin button revealed on group hover/focus-within.
 * @property {string} menuActions - Expanded actions row rendered on its own line below the logo row, in icons and list modes.
 * @property {string} menuActionsRail - Collapsed rail actions area stacked 4px below the logo/toggle slot.
 * @property {string} menuPinButton - Collapsed-sidebar toggle on the expanded logo line at the row end; no colour transition, so the palette swaps with the sidebar in the same frame.
 * @property {string} menuPinButtonRail - Collapse/pin button overlaid on the 36px rail logo slot: hidden at rest, revealed on group hover and keyboard focus.
 * @property {string} topLogo - Start cell of the top region holding the logo button, when the header is off.
 * @property {string} expandSidebarButton - Logo button, first item of the top bar, shown while the collapsed sidebar is hidden.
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
  readonly menuRailBrand: string;
  readonly menuActions: string;
  readonly menuActionsRail: string;
  readonly menuPinButton: string;
  readonly menuPinButtonRail: string;
  readonly expandSidebarButton: string;
  readonly topLogo: string;
  readonly topToggle: string;
  readonly topToggleButton: string;
}

/**
 * @description Theme of the harness client root shell.
 * @const rootShellTheme
 * @type {IRootShellTheme}
 * @memberOf module:components/root-shell/theme
 */
export const rootShellTheme = {
  root: 'relative grid min-w-0 flex-1 h-dvh max-h-dvh overflow-hidden bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] [grid-template-columns:var(--rs-dock-left,0px)_minmax(var(--rs-center-min,0px),1fr)_var(--rs-dock-right,0px)] [grid-template-rows:var(--rs-dock-top,0px)_auto_auto_minmax(0,1fr)_auto_var(--rs-dock-bottom,0px)_var(--rs-footer,0px)] transition-[grid-template-columns] duration-300 ease-in-out has-[[role=separator]:active]:transition-none',
  backdrop: 'fixed inset-0 z-[999] bg-[var(--dcf-harness-alias-surface-scrim)]',
  menuHeaderStack: 'flex w-full min-w-0 flex-col gap-3',
  menuHeaderStackRail: 'flex min-w-0 flex-col items-center gap-1',
  menuHeaderRow: 'flex w-full min-w-0 items-center justify-between gap-2',
  menuHeaderRowRail: 'flex w-full min-w-0 items-center justify-center',
  menuRailBrand: 'group/brand relative flex size-9 shrink-0 items-center justify-center',
  menuActions: 'flex min-w-0 flex-1 items-center',
  menuActionsRail: 'flex items-center justify-center',
  menuPinButton:
    'relative flex shrink-0 cursor-pointer items-center gap-3 rounded-lg p-2 text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-alias-border-focus)]',
  menuPinButtonRail:
    'absolute inset-0 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[var(--dcf-harness-fg-muted)] opacity-0 hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-alias-border-focus)] group-hover/brand:opacity-100',
  expandSidebarButton:
    'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  topLogo: 'flex h-[var(--dcf-harness-size-session-topbar)] shrink-0 items-center border-b border-[var(--dcf-harness-color-border)] ps-2',
  topToggle: 'flex gap-1 h-[var(--dcf-harness-size-session-topbar)] shrink-0 items-center border-b border-[var(--dcf-harness-color-border)] pe-2',
  topToggleButton:
    'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
} as const satisfies IRootShellTheme;
