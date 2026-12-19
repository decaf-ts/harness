export interface IChatSuggestedActionsTheme {
  readonly root: string;
  readonly title: string;
  readonly grid: string;
  readonly item: string;
}

export const chatSuggestedActionsTheme = {
  root: 'dcf-chat-suggested-actions block w-full text-left text-sm text-neutral-800 dark:text-neutral-100',
  title:
    'mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400',
  grid: 'm-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2',
  item: 'min-h-11 min-w-[24px] w-full justify-start rounded-lg border border-neutral-300 bg-white px-3 py-2 text-left text-sm text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:focus-visible:outline-primary-300 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:bg-neutral-100 disabled:text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800 dark:disabled:border-neutral-700 dark:disabled:bg-neutral-800 dark:disabled:text-neutral-300 motion-reduce:transition-none forced-colors:border-[ButtonText]',
} as const satisfies IChatSuggestedActionsTheme;
