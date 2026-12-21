/**
 * @module app/components/shell-menu-actions/theme
 * @description Tailwind class slots of the sidebar header actions area.
 */

/**
 * @description Tailwind class slots rendered by {@link ShellMenuActionsComponent}.
 * @property {string} root - Actions row container.
 * @property {string} rootRail - Actions column container in the 64px collapsed rail.
 * @property {string} action - Icon action button in the expanded header row.
 * @property {string} actionRail - Icon action button in the 64px collapsed rail.
 * @property {string} overflowItem - Overflow menu row with icon and label.
 * @property {string} listRoot - Vertical list container of the list display mode.
 * @property {string} listAction - One list-mode action row with icon and label.
 * @property {string} listLabel - Action label in list mode.
 * @property {string} listShortcut - Right-aligned shortcut keys in list mode.
 * @interface IShellMenuActionsTheme
 * @memberOf module:app/components/shell-menu-actions/theme
 */
export interface IShellMenuActionsTheme {
  readonly root: string;
  readonly rootRail: string;
  readonly action: string;
  readonly actionRail: string;
  readonly overflowItem: string;
  readonly listRoot: string;
  readonly listAction: string;
  readonly listLabel: string;
  readonly listShortcut: string;
}

/**
 * @description Theme of the sidebar header actions area.
 * @const shellMenuActionsTheme
 * @type {IShellMenuActionsTheme}
 * @memberOf module:app/components/shell-menu-actions/theme
 */
export const shellMenuActionsTheme = {
  root: 'flex items-center gap-1',
  rootRail: 'flex flex-col items-center gap-1',
  action:
    'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  actionRail:
    'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  overflowItem:
    'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-theme-sm font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  listRoot: 'flex w-full min-w-0 flex-col gap-0.5',
  listAction:
    'flex min-h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-theme-sm font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  listLabel: 'min-w-0 flex-1 truncate whitespace-nowrap',
  listShortcut:
    'ml-auto shrink-0 whitespace-nowrap text-xs font-normal text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IShellMenuActionsTheme;
