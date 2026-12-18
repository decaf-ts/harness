/**
 * @module app/components/workspace-chat/theme
 * @description Tailwind class map of the workspace chat: conversation, composer and the composer selector row.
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
  composer: 'flex w-full shrink-0 flex-col gap-2 pt-2',
  // Selectors start at the left of their row: the model menu is anchored to its trigger's left edge and is 18rem wide, so it stays inside the chat column even when the row wraps.
  selectors: 'flex flex-wrap items-center justify-start gap-2',
} as const satisfies IWorkspaceChatTheme;
