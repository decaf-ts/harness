/**
 * @module app/components/workspace-chat/theme
 * @description Tailwind class map of the workspace chat conversation component.
 */
export interface IWorkspaceChatTheme {
  readonly root: string;
  readonly error: string;
  readonly conversation: string;
  readonly composer: string;
  readonly selectors: string;
}

export const workspaceChatTheme = {
  root: 'flex h-full min-h-0 w-full flex-col gap-3',
  error:
    'rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-400',
  conversation: 'min-h-0 flex-1',
  composer: 'shrink-0 pt-2',
  selectors: 'flex flex-wrap items-center justify-end gap-2',
} as const satisfies IWorkspaceChatTheme;
