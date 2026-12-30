/**
 * @module harness-terminal/ui/components/terminal/theme
 * @description Tailwind class map of the terminal panel.
 * @summary Utility-first class slots of the terminal status line, recovery notice, repair command, alert
 * and emulator wrapper. Every colour utility uses the harness tokens; labels never wrap and the notice
 * buttons stay at a 28px target height.
 */
export interface ITerminalTheme {
  /** Root column filling the right-panel tab content. */
  readonly root: string;
  /** Screen-reader-only wrapper while there is nothing to show. */
  readonly live: string;
  /** Inline notice shown when the session needs a user action; its end stays clear of the close button of the bottom region. */
  readonly notice: string;
  /** Status line typography. */
  readonly status: string;
  /** Action button group. */
  readonly actions: string;
  /** Repair command of missing terminal support. */
  readonly command: string;
  /** Unstyled button class of the notice actions. */
  readonly button: string;
  /** Transport failure alert. */
  readonly alert: string;
  /** Emulator wrapper filling the remaining height. */
  readonly screen: string;
}

export const terminalTheme = {
  root: "flex h-full min-h-0 w-full flex-col bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]",
  live: "sr-only",
  notice:
    "flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--dcf-harness-color-border)] py-1.5 pe-14 ps-3",
  status: "m-0 truncate text-xs font-medium text-[var(--dcf-harness-fg-muted)]",
  actions: "flex min-w-0 flex-wrap items-center gap-1.5",
  command:
    "min-w-0 break-all rounded-md bg-[var(--dcf-harness-interactive-hover)] px-2 py-1 font-mono text-xs",
  button:
    "inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2.5 text-xs font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50",
  alert:
    "m-0 min-w-0 basis-full break-words rounded-md border border-[var(--dcf-harness-color-text-danger)] px-2.5 py-1.5 text-xs text-[var(--dcf-harness-color-text-danger)]",
  screen: "min-h-0 flex-1 overflow-hidden p-2",
} as const satisfies ITerminalTheme;
