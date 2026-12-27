/**
 * @module harness-workspaces/ui/components/panes/theme
 * @description Tailwind class slots of the split panes of the Workspace page.
 * @summary The heading copies the strips of the side panel: the focused pane takes the active
 * tab classes, the other the muted tab classes, and both keep the 4.5:1 contrast of faded text.
 */
export interface IHarnessWorkspacesPanesTheme {
  readonly root: string;
  readonly pane: string;
  readonly paneFocused: string;
  readonly heading: string;
  readonly headingFocused: string;
  readonly headingOther: string;
  readonly title: string;
  readonly titleFocused: string;
  readonly titleOther: string;
  readonly close: string;
  readonly closeFocused: string;
  readonly closeOther: string;
  readonly showOther: string;
  readonly divider: string;
  readonly body: string;
}

export const harnessWorkspacesPanesTheme = {
  root: 'flex h-full min-h-0 w-full min-w-0 bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  pane: 'flex min-h-0 min-w-0 flex-col',
  paneFocused: 'flex min-h-0 min-w-0 flex-col',
  heading:
    'flex h-9 shrink-0 items-center justify-between gap-1 border-b border-[var(--dcf-harness-color-border)] px-2',
  headingFocused: 'bg-transparent',
  headingOther: 'bg-transparent',
  title: 'flex min-w-0 flex-1 truncate rounded-lg px-2 py-1 text-sm font-medium',
  titleFocused: 'text-[var(--dcf-harness-fg)]',
  titleOther: 'text-[var(--dcf-harness-fg-muted)]',
  close:
    'inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  closeFocused: 'text-[var(--dcf-harness-fg)]',
  closeOther: 'text-[var(--dcf-harness-fg-muted)]',
  showOther:
    'inline-flex h-7 shrink-0 cursor-pointer items-center rounded-lg px-2 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  divider: 'relative z-10 flex w-px shrink-0 items-stretch justify-center bg-[var(--dcf-harness-color-border)]',
  body: 'min-h-0 min-w-0 flex-1 overflow-hidden',
} as const satisfies IHarnessWorkspacesPanesTheme;
