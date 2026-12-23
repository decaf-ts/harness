/**
 * @module agent/components/agent-settings-drawer/theme
 * @description Visual slots of the settings drawer.
 * @summary Tailwind utility map with dark pairs for every colour slot. The drawer entry
 * animation references the `agent-settings-drawer-in` keyframes kept in the component
 * stylesheet because keyframes cannot be expressed as utilities.
 */

/**
 * @description Theme contract of {@link DcfAgentSettingsDrawerComponent}.
 * @interface IAgentSettingsDrawerTheme
 */
export interface IAgentSettingsDrawerTheme {
  /** Root dialog container shared by both variants. */
  readonly root: string;
  /** Variant-specific positioning and animation classes. */
  readonly variant: Readonly<Record<'drawer' | 'panel', string>>;
  /** Clickable scrim rendered for the `drawer` variant. */
  readonly scrim: string;
  /** Dialog header row. */
  readonly header: string;
  /** Dialog title heading. */
  readonly title: string;
  /** Close button of the dialog. */
  readonly close: string;
  /** Scrollable body holding cards, empty state and projected content. */
  readonly body: string;
  /** Card wrapping one `ngx-decaf-renderer`. */
  readonly card: string;
  /** Empty state shown when no models are supplied. */
  readonly empty: string;
}

/**
 * @description Tailwind class map of {@link DcfAgentSettingsDrawerComponent}.
 * @const agentSettingsDrawerTheme
 * @type {IAgentSettingsDrawerTheme}
 */
export const agentSettingsDrawerTheme = {
  root: 'dcf-agent-settings-drawer box-border flex flex-col border-0 bg-[var(--dcf-harness-color-bg-elevated)] text-[var(--dcf-harness-fg)] shadow-2xl',
  variant: {
    drawer:
      'fixed inset-y-0 right-0 z-[41] max-h-screen w-[min(420px,100vw)] motion-safe:animate-[agent-settings-drawer-in_200ms_ease-out_both] motion-reduce:animate-none',
    panel: 'relative z-auto max-h-none w-full rounded-lg',
  },
  scrim: 'fixed inset-0 z-40 bg-[var(--dcf-harness-alias-surface-scrim)]',
  header:
    'flex flex-none items-center justify-between gap-3 border-b-[0.5px] border-[var(--dcf-harness-color-border)] px-5 py-4',
  title: 'm-0 text-base font-semibold leading-[calc(var(--dcf-font-size)*24/14)] text-[var(--dcf-harness-fg)]',
  close:
    'inline-flex h-7 w-7 flex-none items-center justify-center rounded-sm bg-transparent text-xl leading-none text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  body: 'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-6 pt-4',
  card: 'box-border rounded-lg border-[0.5px] border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-4',
  empty: 'm-0 px-2 py-6 text-center text-sm text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IAgentSettingsDrawerTheme;
