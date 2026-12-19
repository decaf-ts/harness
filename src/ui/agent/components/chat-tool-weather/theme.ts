/** Tailwind class slots used by the chat weather tool. */
export interface IChatToolWeatherTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly location: string;
  readonly condition: string;
  readonly loading: string;
  readonly error: string;
  readonly temperatures: string;
  readonly temperature: string;
}

/** Theme slots for the chat weather tool. */
export const chatToolWeatherTheme = {
  root: 'dcf-chat-tool-weather block min-w-0 rounded-xl border border-gray-200 bg-white p-3 text-gray-700 shadow-theme-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300',
  header: 'flex items-center gap-3',
  heading: 'flex min-w-0 flex-col',
  location: 'text-sm font-semibold text-gray-900 dark:text-white',
  condition: 'text-sm text-gray-500 dark:text-gray-400',
  loading: 'flex items-center gap-2 py-2 text-sm text-gray-500 dark:text-gray-400',
  error:
    'my-2 rounded-lg border border-danger bg-danger-tint/20 p-2 text-sm text-danger-shade dark:text-danger-tint',
  temperatures:
    'mt-3 flex items-center gap-5 border-t border-gray-200 pt-2 dark:border-gray-700',
  temperature: 'flex flex-1 flex-col text-xs text-gray-500 dark:text-gray-400',
} as const satisfies IChatToolWeatherTheme;
