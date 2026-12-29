/**
 * @module components/root-shell/theme
 * @description Theme of the harness client root shell.
 * @summary Tailwind class slots of the regions grid and of the left part of a page in the menu. The menu, its top and the
 * header are the library's.
 * The grid has explicit tracks read from custom properties that the shell computes from the
 * region models (Tailwind drops `grid-template-areas` in this pipeline, so regions place
 * themselves with `[grid-column]`/`[grid-row]` utilities in their own themes):
 * columns `--rs-dock-left` (right sidebar docked left),
 * `minmax(--rs-center-min, 1fr)` (center column), `--rs-dock-right` (right sidebar docked right);
 * rows `--rs-dock-top`, top, an empty one, main, bottom, `--rs-dock-bottom`, `--rs-footer`.
 */
import { shellResizeBorder } from '@decaf-ts/harness-core/ui/common';

/**
 * @description Tailwind class slots rendered by the root shell.
 * @property {string} root - Regions grid: fills the content of the library shell, page surface and the tracks.
 * @property {string} menuMain - Column of the actions row and of the left part of a page; fills the menu, so only the list scrolls.
 * @property {string} menuMainInset - Inline inset of that column in the open menu and the drawer, as the library insets its
 * own items; the rail has none.
 * @property {string} menuTop - Box of the part above the item list, apart from the first item.
 * @property {string} sidebarHandle - Fixed box of the side-menu resize handle, inside the menu and ending on its edge, at
 * the layer of the other handles of the shell so it stays under the lists and windows that are open. Its own border lies
 * over the line of the menu and is seen only while the handle is hovered, focused or dragged (`shellResizeBorder`).
 * @property {string} backdrop - Narrow drawer dismiss layer.
 * @property {string} expandSidebarButton - Logo button, without a box, shown while the collapsed sidebar is hidden.
 * @property {string} expandSidebarFloating - Cell of that button on a page without a top bar: alone at the top-left corner.
 * @property {string} expandSidebarStart - Cell of that button as the first item of the top bar.
 * @property {string} settingsMenuTitles - Descendant variants given to the library shell on the settings route: the group
 * titles of the Settings menu take `--text-xs` (one step below the item text, `--text-sm` = `--dcf-font-size`) and, from
 * the second title on, the section gets the `mt-3` space step above it; the first title and the other menus keep the
 * library classes.
 * @interface IRootShellTheme
 * @memberOf module:components/root-shell/theme
 */
export interface IRootShellTheme {
  readonly root: string;
  readonly menuMain: string;
  readonly menuMainInset: string;
  readonly menuTop: string;
  readonly sidebarHandle: string;
  readonly backdrop: string;
  readonly expandSidebarButton: string;
  readonly expandSidebarFloating: string;
  readonly expandSidebarStart: string;
  readonly topToggle: string;
  readonly topToggleButton: string;
  readonly settingsMenuTitles: string;
}

/**
 * @description Theme of the harness client root shell.
 * @const rootShellTheme
 * @type {IRootShellTheme}
 * @memberOf module:components/root-shell/theme
 */
export const rootShellTheme = {
  root: 'relative grid h-full min-w-0 overflow-hidden bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] [grid-template-columns:var(--rs-dock-left,0px)_minmax(var(--rs-center-min,0px),1fr)_var(--rs-dock-right,0px)] [grid-template-rows:var(--rs-dock-top,0px)_auto_auto_minmax(0,1fr)_auto_var(--rs-dock-bottom,0px)_var(--rs-footer,0px)] transition-[grid-template-columns] duration-300 ease-in-out has-[[role=separator]:active]:transition-none',
  menuMain: 'relative flex h-full min-h-0 w-full flex-col gap-3',
  menuMainInset: 'px-2',
  menuTop: 'mb-3 w-full',
  sidebarHandle: `fixed inset-y-0 z-10 w-2 border-r border-transparent ${shellResizeBorder}`,
  backdrop: 'fixed inset-0 z-[999] bg-[var(--dcf-harness-alias-surface-scrim)]',
  expandSidebarButton:
    'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  expandSidebarFloating: 'absolute left-3 top-3 z-20',
  expandSidebarStart: 'flex h-[var(--dcf-harness-size-session-topbar)] shrink-0 items-center border-b border-[var(--dcf-harness-color-border)] ps-2',
  topToggle: 'flex gap-1 h-[var(--dcf-harness-size-session-topbar)] shrink-0 items-center border-b border-[var(--dcf-harness-color-border)] pe-2',
  topToggleButton:
    'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  settingsMenuTitles:
    '[&_.dcf-menu-separator-heading]:[font-size:var(--text-xs)] [&_ul>li:not(:first-child)_.dcf-menu-separator-section]:mt-3',
} as const satisfies IRootShellTheme;
