/**
 * @module harness-workspaces/ui/components/chat/theme
 * @description Tailwind class map of what the Workspace page adds to the chat: the footer.
 * @summary The footer follows the width of the chat column (`--dcf-chat-width`) and of the composer block,
 * the query container it is projected into.
 */
export interface IHarnessWorkspaceChatTheme {
  readonly footer: string;
  readonly footerItem: string;
  readonly footerIcon: string;
  readonly footerLabel: string;
  readonly footerCounterLabel: string;
  readonly footerCounterValue: string;
  readonly footerBranch: string;
}

export const harnessWorkspaceChatTheme = {
  footer:
    'mx-auto flex min-h-6 w-full min-w-0 max-w-[var(--dcf-chat-width,768px)] flex-wrap items-center gap-x-5 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)]',
  footerItem: 'inline-flex min-w-0 items-center gap-2',
  footerIcon: 'inline-flex size-3.5 shrink-0 items-center justify-center',
  footerLabel: 'whitespace-nowrap',
  // Icon and value only when the composer is 468px wide or less; the label stays for screen readers.
  footerCounterLabel: '@max-[469px]:sr-only whitespace-nowrap',
  footerCounterValue: 'hidden whitespace-nowrap @max-[469px]:inline',
  footerBranch: 'min-w-0 overflow-hidden whitespace-nowrap',
} as const satisfies IHarnessWorkspaceChatTheme;
