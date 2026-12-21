/**
 * @module app/components/main/main.theme
 * @description Tailwind class map of the main component.
 */
export interface IMainTheme {
  readonly root: string;
  readonly body: string;
  readonly error: string;
  readonly state: string;
  readonly stateText: string;
  readonly contentEnter: string;
  readonly contentLeave: string;
  readonly stateEnter: string;
  readonly stateLeave: string;
}

export const mainTheme = {
  root: 'flex w-full flex-col text-sm text-gray-700 dark:text-gray-200',
  body: 'flex w-full flex-col gap-3 pt-3',
  error: 'm-0 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-300',
  state: 'flex flex-col items-center gap-2 py-6 text-center',
  stateText: 'text-gray-700 dark:text-gray-200',
  contentEnter: 'animate-[dcfh-fade-in_150ms_ease-out_both]',
  contentLeave: 'animate-[dcfh-fade-out_100ms_ease-out_both]',
  stateEnter: 'animate-[dcfh-fade-in_150ms_ease-out_both]',
  stateLeave: 'animate-[dcfh-fade-out_100ms_ease-out_both]',
} as const satisfies IMainTheme;
