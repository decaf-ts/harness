/**
 * @module app/components/main/main.theme
 * @description Tailwind class map of the main component.
 */
export interface IMainTheme {
  readonly root: string;
  readonly body: string;
  readonly state: string;
  readonly stateText: string;
}

export const mainTheme = {
  root: 'flex w-full flex-col text-sm text-gray-700 dark:text-gray-200',
  body: 'flex w-full flex-col gap-3 pt-3',
  state: 'flex flex-col items-center gap-2 py-6 text-center',
  stateText: 'text-gray-700 dark:text-gray-200',
} as const satisfies IMainTheme;
