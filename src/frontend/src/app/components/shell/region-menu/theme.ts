/**
 * @module components/root-shell/region-menu/theme
 * @description Theme of the shell region menu.
 */

/**
 * @description Tailwind class slots of the region menu.
 * @property {string} root - Positioning context of the trigger and the panel.
 * @property {string} trigger - Icon-only trigger button (`dropdown-toggle` is the library
 * dropdown's documented own-toggle hook, not a styling class).
 * @property {string} panel - Dropdown panel skin and placement (passed as `baseClassName`).
 * @property {string} heading - "Move to" caption.
 * @property {string} positions - Row of the four position items.
 * @property {string} position - One position item.
 * @property {string} positionCurrent - Current position item (separate set, never stacked).
 * @property {string} separator - Divider between groups.
 * @property {string} item - Text item with icon, label and optional shortcut.
 * @property {string} itemLabel - Label of a text item.
 * @property {string} shortcut - Shortcut hint of a text item.
 * @interface IShellRegionMenuTheme
 * @memberOf module:components/root-shell/region-menu/theme
 */
export interface IShellRegionMenuTheme {
  readonly root: string;
  readonly trigger: string;
  readonly panel: string;
  readonly heading: string;
  readonly positions: string;
  readonly position: string;
  readonly positionCurrent: string;
  readonly separator: string;
  readonly item: string;
  readonly itemLabel: string;
  readonly shortcut: string;
}

const focus =
  'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]';

/**
 * @description Theme of the shell region menu.
 * @const shellRegionMenuTheme
 * @type {IShellRegionMenuTheme}
 * @memberOf module:components/root-shell/region-menu/theme
 */
export const shellRegionMenuTheme = {
  root: 'relative',
  trigger: `dropdown-toggle inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] ${focus}`,
  panel:
    'absolute end-0 top-full z-[1100] mt-1 w-64 rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-2 text-sm text-[var(--dcf-harness-fg)] shadow-lg',
  heading: 'px-2 pb-1 pt-0.5 text-[var(--dcf-harness-fg-muted)]',
  positions: 'flex items-center gap-1 px-1 pb-1',
  position: `inline-flex size-9 items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] ${focus}`,
  positionCurrent: `inline-flex size-9 items-center justify-center rounded-lg bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg)] ${focus}`,
  separator: 'my-1 h-px bg-[var(--dcf-harness-bg-2)]',
  item: `flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-[var(--dcf-harness-interactive-hover)] disabled:cursor-not-allowed disabled:opacity-50 ${focus}`,
  itemLabel: 'flex-1',
  shortcut: 'text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IShellRegionMenuTheme;
