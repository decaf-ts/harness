/**
 * @module harness-workspaces/ui/components/chat/theme
 * @description Tailwind class map of what the Workspace page adds to the chat: the new-conversation row above
 * the composer and the footer below it.
 * @summary The row above the composer and the footer follow the width of the chat column (`--dcf-chat-width`)
 * and of the composer block, the query container they are projected into.
 */
export interface IHarnessWorkspaceChatTheme {
  readonly footer: string;
  readonly footerItem: string;
  readonly footerIcon: string;
  readonly footerLabel: string;
  readonly footerCounterLabel: string;
  readonly footerCounterValue: string;
  readonly footerBranch: string;
  readonly footerSeat: string;
  readonly composerRow: string;
  readonly composerRowStart: string;
  readonly composerRowEnd: string;
  readonly workspaceSelector: string;
  readonly workspaceTriggerHost: string;
  readonly workspaceTrigger: string;
  readonly workspaceFolder: string;
  readonly workspaceTitle: string;
  readonly workspaceChevron: string;
  readonly worktreeStatus: string;
  readonly worktreeError: string;
}

export const harnessWorkspaceChatTheme = {
  footer:
    'mx-auto flex min-h-6 w-full min-w-0 max-w-[var(--dcf-chat-width,768px)] flex-wrap items-center gap-x-3 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)]',
  footerItem: 'inline-flex min-w-0 items-center gap-1.5',
  footerIcon: 'inline-flex size-3.5 shrink-0 items-center justify-center',
  footerLabel: 'whitespace-nowrap',
  // Icon and value only when the composer content box is narrower than 723px (755px outer, since the
  // composer's px-4 pads 16px each side), where the labels no longer fit on one line with a
  // 24-character branch and counts such as 279.6K; the label stays for screen readers.
  footerCounterLabel: '@max-[723px]:sr-only whitespace-nowrap',
  footerCounterValue: 'hidden whitespace-nowrap @max-[723px]:inline',
  footerBranch: 'min-w-0 overflow-hidden whitespace-nowrap',
  // Cancels the branch seat's own px-2 so folder, branch and counters sit the footer gap apart.
  footerSeat: '-mx-2 flex min-w-0 items-center',
  composerRow:
    'flex w-full min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-[2.5px]',
  composerRowStart: 'flex min-w-0 flex-1 flex-wrap items-center gap-1',
  composerRowEnd: 'flex shrink-0 items-center gap-2',
  workspaceSelector: 'relative flex min-w-0 items-center',
  workspaceTriggerHost: 'flex min-w-0 [&>div]:flex [&>div]:min-w-0 [&>div]:flex-1',
  workspaceTrigger:
    'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-lg bg-transparent px-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-none text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  workspaceFolder:
    'flex size-3.5 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  workspaceTitle:
    'min-w-0 max-w-[28ch] truncate whitespace-nowrap text-[var(--dcf-harness-fg)]',
  workspaceChevron:
    'flex size-3 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  worktreeStatus:
    'm-0 text-[length:calc(var(--dcf-font-size)*12/14)] leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  worktreeError:
    'm-0 text-[length:calc(var(--dcf-font-size)*12/14)] leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-color-text-danger)]',
} as const satisfies IHarnessWorkspaceChatTheme;
