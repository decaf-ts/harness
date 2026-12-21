export interface IChatNotificationTheme {
  readonly root: string;
  readonly list: string;
  readonly notification: string;
  readonly severity: Readonly<Record<'info' | 'success' | 'warning' | 'error', string>>;
  readonly icon: string;
  readonly body: string;
  readonly title: string;
  readonly message: string;
  readonly action: string;
  readonly close: string;
}

export const chatNotificationTheme = {
  root: 'dcf-chat-notification relative z-20 block min-w-0',
  list: 'pointer-events-none flex flex-col gap-2',
  notification:
    'animate-slide-top pointer-events-auto flex min-w-0 items-start gap-2 rounded-lg border border-l-4 bg-[var(--dcf-harness-color-bg-elevated)] p-3 shadow-theme-sm motion-reduce:animate-none forced-colors:border-[CanvasText]',
  severity: {
    info: 'border-info',
    success: 'border-[var(--dcf-harness-color-success)]',
    warning: 'border-[var(--dcf-harness-color-warning)]',
    error: 'border-[var(--dcf-harness-color-danger)]',
  },
  icon: 'mt-0.5 shrink-0',
  body: 'min-w-0 flex-1',
  title: 'mb-1 mt-0 text-sm font-semibold text-[var(--dcf-harness-fg)]',
  message: 'm-0 break-words text-sm text-[var(--dcf-harness-fg-muted)]',
  action:
    'min-h-11 min-w-11 shrink-0 rounded-md border border-[var(--dcf-harness-color-border)] px-3 text-sm font-medium text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  close:
    'dcf-touch-target min-h-11 min-w-11 shrink-0 rounded-md text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
} as const satisfies IChatNotificationTheme;
