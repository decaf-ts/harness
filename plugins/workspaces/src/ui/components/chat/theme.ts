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
  readonly composerRow: string;
  readonly composerRowStart: string;
  readonly composerRowEnd: string;
  readonly workspaceSelector: string;
  readonly workspaceTriggerHost: string;
  readonly workspaceTrigger: string;
  readonly workspaceFolder: string;
  readonly workspaceTitle: string;
  readonly workspaceChevron: string;
  readonly workspaceMenu: string;
  readonly workspaceItem: string;
  readonly workspaceItemLabel: string;
  readonly workspaceItemCheck: string;
  readonly worktreeStatus: string;
  readonly worktreeError: string;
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
  composerRow:
    'flex w-full min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1',
  composerRowStart: 'flex min-w-0 flex-1 flex-wrap items-center gap-1',
  composerRowEnd: 'flex shrink-0 items-center gap-2',
  workspaceSelector: 'relative flex min-w-0 items-center',
  workspaceTriggerHost: 'flex min-w-0 [&>div]:flex [&>div]:min-w-0 [&>div]:flex-1',
  workspaceTrigger:
    'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-lg bg-transparent px-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-none text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  workspaceFolder:
    'flex size-3.5 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  workspaceTitle:
    'min-w-0 max-w-[28ch] truncate whitespace-nowrap text-[var(--dcf-harness-fg)]',
  workspaceChevron:
    'flex size-3 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  workspaceMenu:
    'absolute bottom-full left-0 z-40 mb-1 flex max-h-72 w-72 max-w-[min(18rem,80vw)] flex-col gap-1 rounded-lg border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  workspaceItem:
    'flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 text-left text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  workspaceItemLabel: 'min-w-0 flex-1 truncate',
  workspaceItemCheck: 'flex size-3.5 shrink-0 items-center justify-center',
  worktreeStatus:
    'm-0 text-[length:calc(var(--dcf-font-size)*12/14)] leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
  worktreeError:
    'm-0 text-[length:calc(var(--dcf-font-size)*12/14)] leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-color-text-danger)]',
} as const satisfies IHarnessWorkspaceChatTheme;
