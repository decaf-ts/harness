/**
 * @module app/components/workspace-terminal/theme
 * @description Tailwind class map of the Workspace right-panel terminal.
 * @summary Utility-first class slots of the terminal toolbar, status line, alert and emulator
 * wrapper. Every colour utility uses the harness tokens; labels never wrap and the New terminal /
 * Reconnect controls stay at a 28px target height.
 */
export interface IWorkspaceTerminalTheme {
  /** Root column filling the right-panel tab content. */
  readonly root: string;
  /** Toolbar holding the status line and the action buttons. */
  readonly bar: string;
  /** Status line typography. */
  readonly status: string;
  /** Action button group. */
  readonly actions: string;
  /** Unstyled button class for New terminal and Reconnect. */
  readonly button: string;
  /** Transport failure alert. */
  readonly alert: string;
  /** Emulator wrapper filling the remaining height. */
  readonly screen: string;
}

export const workspaceTerminalTheme = {
  root: "flex h-full min-h-0 w-full flex-col bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]",
  bar: "flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-1.5",
  status: "m-0 truncate text-xs font-medium text-[var(--dcf-harness-fg-muted)]",
  actions: "flex shrink-0 items-center gap-1.5",
  button:
    "inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2.5 text-xs font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50",
  alert:
    "mx-3 mt-2 rounded-md border border-[var(--dcf-harness-color-text-danger)] px-2.5 py-1.5 text-xs text-[var(--dcf-harness-color-text-danger)]",
  screen: "min-h-0 flex-1 overflow-hidden p-2",
} as const satisfies IWorkspaceTerminalTheme;
