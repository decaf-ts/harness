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
    'animate-slide-top pointer-events-auto flex min-w-0 items-start gap-2 rounded-lg border border-l-4 bg-white p-3 shadow-theme-sm dark:bg-gray-900 motion-reduce:animate-none forced-colors:border-[CanvasText]',
  severity: {
    info: 'border-info',
    success: 'border-success-500',
    warning: 'border-warning-500',
    error: 'border-error-500 dark:border-error-400',
  },
  icon: 'mt-0.5 shrink-0',
  body: 'min-w-0 flex-1',
  title: 'mb-1 mt-0 text-sm font-semibold text-gray-900 dark:text-white',
  message: 'm-0 break-words text-sm text-gray-600 dark:text-gray-300',
  action:
    'min-h-11 min-w-11 shrink-0 rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-900 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-600 focus-visible:outline-offset-2 dark:border-gray-600 dark:text-white dark:focus-visible:outline-primary-300 forced-colors:focus-visible:outline-[Highlight]',
  close:
    'dcf-touch-target min-h-11 min-w-11 shrink-0 rounded-md text-gray-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-600 focus-visible:outline-offset-2 dark:text-gray-300 dark:focus-visible:outline-primary-300 forced-colors:focus-visible:outline-[Highlight]',
} as const satisfies IChatNotificationTheme;
