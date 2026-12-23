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
  root: 'dcf-agent-sidebar box-border flex h-full min-h-0 flex-none flex-col gap-1.5 overflow-hidden border-r-[0.5px] border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-sm leading-[calc(var(--dcf-font-size)*22/14)] text-[var(--dcf-harness-fg)]',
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
    'min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[length:calc(var(--dcf-font-size)*17/14)] font-semibold leading-[calc(var(--dcf-font-size)*24/14)] tracking-[0.02em] text-[var(--dcf-harness-fg)]',
  toggle:
    'inline-flex h-7 w-7 flex-none items-center justify-center rounded-sm bg-transparent text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  toggleGlyph: 'text-lg leading-none',
  newSession:
    'flex h-9 w-full flex-none cursor-pointer items-center justify-center gap-1.5 rounded-md border-[0.5px] border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2 font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:border-[var(--dcf-harness-color-border)] disabled:bg-[var(--dcf-harness-interactive-active)] disabled:text-[var(--dcf-harness-fg-muted)] forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  newSessionCollapsed:
    'flex h-9 w-9 flex-none cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent bg-transparent p-0 font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:text-[var(--dcf-harness-fg-muted)] forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  newSessionGlyph: 'flex-none text-lg leading-none',
  newSessionLabel: 'min-w-0 overflow-hidden text-ellipsis whitespace-nowrap',
  region: 'mt-0.5 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden',
  plugins:
    'm-0 flex flex-none list-none flex-col gap-0.5 border-t-[0.5px] border-[var(--dcf-harness-color-border)] py-1',
  pluginsCollapsed: 'm-0 flex flex-none list-none flex-col gap-0.5 border-t-[0.5px] border-transparent py-1',
  plugin: 'min-w-0',
  pluginButton:
    'flex min-h-8 w-full cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-3 py-1.5 text-left text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  pluginButtonCollapsed:
    'flex min-h-8 w-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 bg-transparent p-0 text-left text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  pluginDot: 'h-2 w-2 flex-none rounded-full',
  pluginDotState: {
    active: 'bg-[var(--dcf-harness-color-success)]',
    inactive: 'bg-[var(--dcf-harness-fg-muted)]',
    error: 'bg-[var(--dcf-harness-color-danger)]',
  },
  pluginLabel: 'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[var(--dcf-harness-fg)]',
  pluginState: 'flex-none text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  footer: 'flex min-w-0 flex-none flex-col',
  footerCollapsed: 'items-center',
  hidden: 'hidden',
} as const satisfies IAgentSidebarTheme;
