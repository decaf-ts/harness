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
  root: 'dcf-agent-settings-drawer box-border flex flex-col border-0 bg-white text-gray-900 shadow-2xl dark:bg-gray-900 dark:text-gray-100',
  variant: {
    drawer:
      'fixed inset-y-0 right-0 z-[41] max-h-screen w-[min(420px,100vw)] motion-safe:animate-[agent-settings-drawer-in_200ms_ease-out_both] motion-reduce:animate-none',
    panel: 'relative z-auto max-h-none w-full rounded-lg',
  },
  scrim: 'fixed inset-0 z-40 bg-gray-950/40',
  header:
    'flex flex-none items-center justify-between gap-3 border-b-[0.5px] border-gray-200 px-5 py-4 dark:border-gray-700',
  title: 'm-0 text-base font-semibold leading-6 text-gray-900 dark:text-white',
  close:
    'inline-flex h-7 w-7 flex-none items-center justify-center rounded-sm bg-transparent text-xl leading-none text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-600 focus-visible:outline-offset-[-2px] dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white dark:focus-visible:outline-primary-300 forced-colors:focus-visible:outline-[Highlight]',
  body: 'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-6 pt-4',
  card: 'box-border rounded-lg border-[0.5px] border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800',
  empty: 'm-0 px-2 py-6 text-center text-sm text-gray-600 dark:text-gray-300',
} as const satisfies IAgentSettingsDrawerTheme;
