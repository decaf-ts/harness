/**
 * @module harness-workspaces/ui/components/panes/theme
 * @description Tailwind class slots of the split panes of the Workspace page.
 * @summary The heading copies the strips of the side panel: the title of the focused pane takes the
 * colour of the active tab, the other the muted one, which keeps the 4.5:1 contrast of faded text.
 */
export interface IHarnessWorkspacesPanesTheme {
  /** Every wrapper while there is one pane: no box of its own. */
  readonly alone: string;
  readonly root: string;
  readonly pane: string;
  readonly heading: string;
  readonly titleFocused: string;
  readonly titleOther: string;
  /** Button of the heading. */
  readonly action: string;
  readonly divider: string;
  readonly body: string;
}

const TITLE = 'min-w-0 flex-1 truncate px-2 py-1 text-sm font-medium';

export const harnessWorkspacesPanesTheme = {
  alone: 'contents',
  // The library page wrappers between the card and the slot have no height, so `h-full` collapses to 0:
  // like the chat of a single pane, the region fills the positioned page (`.dcf-page`) through `inset-0`.
  root: 'absolute inset-0 flex min-h-0 min-w-0 bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  pane: 'flex min-h-0 min-w-0 basis-0 flex-col',
  heading: 'flex h-9 shrink-0 items-center gap-1 border-b border-[var(--dcf-harness-color-border)] px-2',
  titleFocused: `${TITLE} text-[var(--dcf-harness-fg)]`,
  titleOther: `${TITLE} text-[var(--dcf-harness-fg-muted)]`,
  action:
    'inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  divider: 'relative z-10 w-px shrink-0 bg-[var(--dcf-harness-color-border)]',
  // Positioned so the absolutely placed chat of a pane fills that pane alone, never the whole page.
  body: 'relative min-h-0 min-w-0 flex-1 overflow-hidden',
} as const satisfies IHarnessWorkspacesPanesTheme;
