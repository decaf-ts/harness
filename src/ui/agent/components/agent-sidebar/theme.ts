/**
 * @module agent/components/agent-sidebar/theme
 * @description Visual slots of the agent sidebar.
 * @summary Tailwind utility map with dark pairs for every colour slot. Collapsed state is
 * selected by the component through the `variant`, `newSession`/`newSessionCollapsed`,
 * `pluginButton`/`pluginButtonCollapsed` and `hidden` slots instead of state classes.
 */

/**
 * @description Theme contract of {@link DcfAgentSidebarComponent}.
 * @interface IAgentSidebarTheme
 */
export interface IAgentSidebarTheme {
  /** Root navigation column. */
  readonly root: string;
  /** Expanded/collapsed width and padding classes. */
  readonly variant: Readonly<Record<'expanded' | 'collapsed', string>>;
  /** Top brand row. */
  readonly top: string;
  /** Brand group holding the slot and the brand name. */
  readonly brand: string;
  /** Extra collapsed brand classes. */
  readonly brandCollapsed: string;
  /** Brand slot wrapper. */
  readonly brandSlot: string;
  /** Brand name text. */
  readonly brandName: string;
  /** Collapse/expand toggle trigger. */
  readonly toggle: string;
  /** Toggle chevron glyph. */
  readonly toggleGlyph: string;
  /** New-session trigger in the expanded state. */
  readonly newSession: string;
  /** New-session trigger in the collapsed state. */
  readonly newSessionCollapsed: string;
  /** New-session plus glyph. */
  readonly newSessionGlyph: string;
  /** New-session visible label. */
  readonly newSessionLabel: string;
  /** Sessions projection region. */
  readonly region: string;
  /** Plugin status list in the expanded state. */
  readonly plugins: string;
  /** Plugin status list in the collapsed state. */
  readonly pluginsCollapsed: string;
  /** Single plugin row. */
  readonly plugin: string;
  /** Plugin row trigger in the expanded state. */
  readonly pluginButton: string;
  /** Plugin row trigger in the collapsed state. */
  readonly pluginButtonCollapsed: string;
  /** Plugin status dot base classes. */
  readonly pluginDot: string;
  /** Plugin status dot colour classes keyed by state. */
  readonly pluginDotState: Readonly<Record<'active' | 'inactive' | 'error', string>>;
  /** Plugin label text. */
  readonly pluginLabel: string;
  /** Plugin state text. */
  readonly pluginState: string;
  /** Footer projection row. */
  readonly footer: string;
  /** Extra collapsed footer classes. */
  readonly footerCollapsed: string;
  /** Hides an element while collapsed. */
  readonly hidden: string;
}

/**
 * @description Tailwind class map of {@link DcfAgentSidebarComponent}.
 * @const agentSidebarTheme
 * @type {IAgentSidebarTheme}
 */
export const agentSidebarTheme = {
  root: 'dcf-agent-sidebar box-border flex h-full min-h-0 flex-none flex-col gap-1.5 overflow-hidden border-r-[0.5px] border-gray-200 bg-gray-50 text-sm leading-[22px] text-gray-900 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100',
  variant: {
    expanded:
      'w-[var(--dcf-sidebar-width,260px)] px-2 py-1.5 transition-[width] duration-200 ease-out motion-reduce:transition-none',
    collapsed:
      'w-[var(--dcf-sidebar-rail-width,56px)] px-2.5 pb-1.5 pt-3 transition-[width] duration-200 ease-out motion-reduce:transition-none',
  },
  top: 'flex h-10 min-w-0 flex-none items-center justify-between gap-1.5 overflow-hidden',
  brand: 'inline-flex min-w-0 items-center gap-1.5 overflow-hidden',
  brandCollapsed: 'w-9 justify-center',
  brandSlot: 'inline-flex flex-none items-center justify-center',
  brandName:
    'min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[17px] font-semibold leading-6 tracking-[0.02em] text-gray-900 dark:text-white',
  toggle:
    'inline-flex h-7 w-7 flex-none items-center justify-center rounded-sm bg-transparent text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-600 focus-visible:outline-offset-[-2px] dark:text-gray-300 dark:hover:bg-gray-800 dark:focus-visible:outline-primary-300 forced-colors:focus-visible:outline-[Highlight]',
  toggleGlyph: 'text-lg leading-none',
  newSession:
    'flex h-9 w-full flex-none cursor-pointer items-center justify-center gap-1.5 rounded-md border-[0.5px] border-gray-300 bg-white px-3 py-2 font-medium text-gray-900 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-600 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus-visible:outline-primary-300 dark:disabled:border-gray-700 dark:disabled:bg-gray-800 dark:disabled:text-gray-300 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  newSessionCollapsed:
    'flex h-9 w-9 flex-none cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent bg-transparent p-0 font-medium text-gray-900 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-600 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:text-gray-600 dark:text-gray-100 dark:hover:bg-gray-800 dark:focus-visible:outline-primary-300 dark:disabled:text-gray-300 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  newSessionGlyph: 'flex-none text-lg leading-none',
  newSessionLabel: 'min-w-0 overflow-hidden text-ellipsis whitespace-nowrap',
  region: 'mt-0.5 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden',
  plugins:
    'm-0 flex flex-none list-none flex-col gap-0.5 border-t-[0.5px] border-gray-200 py-1 dark:border-gray-700',
  pluginsCollapsed: 'm-0 flex flex-none list-none flex-col gap-0.5 border-t-[0.5px] border-transparent py-1',
  plugin: 'min-w-0',
  pluginButton:
    'flex min-h-8 w-full cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-3 py-1.5 text-left text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-600 focus-visible:outline-offset-[-2px] dark:text-gray-300 dark:hover:bg-gray-800 dark:focus-visible:outline-primary-300 forced-colors:focus-visible:outline-[Highlight]',
  pluginButtonCollapsed:
    'flex min-h-8 w-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 bg-transparent p-0 text-left text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-600 focus-visible:outline-offset-[-2px] dark:text-gray-300 dark:hover:bg-gray-800 dark:focus-visible:outline-primary-300 forced-colors:focus-visible:outline-[Highlight]',
  pluginDot: 'h-2 w-2 flex-none rounded-full',
  pluginDotState: {
    active: 'bg-success-600 dark:bg-success-400',
    inactive: 'bg-gray-500 dark:bg-gray-400',
    error: 'bg-error-600 dark:bg-error-400',
  },
  pluginLabel: 'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-gray-900 dark:text-gray-100',
  pluginState: 'flex-none text-xs leading-[18px] text-gray-600 dark:text-gray-300',
  footer: 'flex min-w-0 flex-none flex-col',
  footerCollapsed: 'items-center',
  hidden: 'hidden',
} as const satisfies IAgentSidebarTheme;
