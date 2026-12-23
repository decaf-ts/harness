/**
 * @module agent/components/agent-session-header/theme
 * @description Visual slots of the session header bar.
 * @summary Tailwind utility map with dark pairs for every colour slot.
 */

/**
 * @description Theme contract of {@link DcfAgentSessionHeaderComponent}.
 * @interface IAgentSessionHeaderTheme
 */
export interface IAgentSessionHeaderTheme {
  /** Header grid wrapping the leading slot and the title row. */
  readonly root: string;
  /** Leading projection region. */
  readonly leading: string;
  /** Title, status chip and actions row. */
  readonly row: string;
  /** Column holding the title and optional subtitle. */
  readonly titleCluster: string;
  /** Session title heading. */
  readonly title: string;
  /** Optional session subtitle. */
  readonly subtitle: string;
  /** Status chip container. */
  readonly status: string;
  /** Status dot classes keyed by session status. */
  readonly statusDot: Readonly<Record<'idle' | 'running' | 'done' | 'error', string>>;
  /** Actions projection region plus the menu trigger. */
  readonly actions: string;
  /** Menu trigger button. */
  readonly menu: string;
}

/**
 * @description Tailwind class map of {@link DcfAgentSessionHeaderComponent}.
 * @const agentSessionHeaderTheme
 * @type {IAgentSessionHeaderTheme}
 */
export const agentSessionHeaderTheme = {
  root: 'dcf-agent-session-header grid min-h-[76px] grid-cols-[auto_minmax(0,1fr)] border-b-[0.5px] border-[var(--dcf-harness-color-border)] pb-0 pl-5 pr-7 pt-2.5 text-[var(--dcf-harness-fg)]',
  leading: 'flex min-w-0 items-center gap-2',
  row: 'col-start-2 flex min-w-0 items-center gap-3 pb-2.5',
  titleCluster: 'flex min-w-0 flex-1 flex-col justify-center',
  title: 'm-0 truncate text-base font-semibold leading-[calc(var(--dcf-font-size)*22/14)] text-[var(--dcf-harness-fg)]',
  subtitle: 'm-0 truncate text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  status:
    'inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg)]',
  statusDot: {
    idle: 'h-2 w-2 rounded-full bg-[var(--dcf-harness-fg-muted)]',
    running: 'h-2 w-2 rounded-full bg-[var(--dcf-harness-color-primary)]',
    done: 'h-2 w-2 rounded-full bg-[var(--dcf-harness-color-success)]',
    error: 'h-2 w-2 rounded-full bg-[var(--dcf-harness-color-danger)]',
  },
  actions: 'ml-auto flex flex-none items-center gap-1.5',
  menu: 'inline-flex h-7 w-7 items-center justify-center rounded-sm bg-transparent text-lg leading-none text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
} as const satisfies IAgentSessionHeaderTheme;
