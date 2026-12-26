/**
 * @module harness-workspaces/ui/components/info/theme
 * @description Class map of the icon and the floating box of the session info.
 */

/** Class slots of the icon and its box. */
export interface IHarnessWorkspacesInfoTheme {
  readonly button: string;
  readonly panel: string;
  /** Clips the line on top of the first group, which `list` pulls up. */
  readonly clip: string;
  readonly list: string;
}

export const harnessWorkspacesInfoTheme = {
  // The look of the two buttons of the top bar. Off, it stays in the tab order and keeps a contrast of 4.5:1.
  button:
    "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] aria-disabled:cursor-not-allowed aria-disabled:opacity-90 aria-disabled:hover:bg-transparent aria-disabled:hover:text-[var(--dcf-harness-fg-muted)]",
  panel:
    "fixed z-50 flex max-h-[calc(100dvh-1rem)] w-80 max-w-[calc(100vw-1rem)] flex-col overflow-y-auto overscroll-contain rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] px-3 text-left text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] outline-hidden [box-shadow:var(--dcf-harness-shadow-popover)]",
  clip: "shrink-0 overflow-clip",
  list: "-mt-px flex flex-col",
} as const satisfies IHarnessWorkspacesInfoTheme;
