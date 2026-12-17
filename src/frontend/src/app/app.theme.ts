/**
 * @module app/app.theme
 * @description Tailwind class slots of the harness root placeholders.
 * @summary Placeholder content of the root shell regions; replaced as real panels land.
 */
export const appTheme = {
  pane: 'flex min-h-0 flex-1 items-center justify-center p-3 text-sm text-gray-600 dark:text-gray-300',
  bar: 'flex w-full items-center px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200',
  overlay:
    'pointer-events-auto absolute bottom-4 left-4 rounded-lg bg-gray-900 px-3 py-2 text-xs text-white shadow-lg dark:bg-white dark:text-gray-900',
  outlet: 'relative block h-full min-h-0 w-full',
} as const;
