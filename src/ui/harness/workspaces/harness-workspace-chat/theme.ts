/**
 * @module harness-ui/workspaces/harness-workspace-chat/theme
 * @description Tailwind class map of the workspace chat: conversation, composer and the composer selector row.
 * @summary The root is a named-width query container (`@container`) the children measure against, so the
 * transcript column and the composer card follow the chat region width instead of the viewport. The root
 * height subtracts the shell header and page paddings (`134px` wide, `198px` under the narrow shell
 * breakpoint) so the transcript scrolls inside the region and the docked composer stays on screen.
 */
export interface IHarnessWorkspaceChatTheme {
  readonly root: string;
  readonly error: string;
  readonly conversation: string;
  readonly messageColumn: string;
  readonly composer: string;
  readonly composerCard: string;
  readonly selectors: string;
}

export const harnessWorkspaceChatTheme = {
  root: '@container flex h-[calc(100dvh_-_134px)] max-[769px]:h-[calc(100dvh_-_198px)] min-h-0 w-full flex-col gap-3 overflow-hidden',
  error:
    'rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-400',
  conversation: 'min-h-0 flex-1',
  messageColumn:
    'mx-auto flex w-full max-w-[calc(clamp(680px,64cqw,880px)_+_2.5rem)] min-w-0 flex-col gap-2 px-5',
  composer: 'flex w-full shrink-0 flex-col items-center gap-2 px-4 pb-1 pt-2',
  composerCard:
    '@container mx-auto w-full max-w-[calc(clamp(680px,64cqw,880px)_+_2rem)] [&>div]:flex-wrap [&>div]:justify-start [&>div]:gap-3 [&>div]:@max-[560px]:gap-2 [&>div>div:first-child]:flex-wrap [&>div>div:last-child]:ml-auto [&>div>div:last-child]:shrink-0',
  selectors: 'flex min-w-0 flex-wrap items-center gap-1',
} as const satisfies IHarnessWorkspaceChatTheme;
