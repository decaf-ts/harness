/**
 * @module harness-git/ui/components/changes/theme
 * @description Tailwind class map of the Changes panel layout.
 */

/** Class slots of the Changes panel. */
export interface IHarnessGitChangesTheme {
  readonly root: string;
  readonly selectors: string;
  readonly message: string;
  readonly actionError: string;
  readonly body: string;
  readonly bodyLeft: string;
  readonly bodyRight: string;
  readonly bodyAuto: string;
  readonly fileList: string;
  readonly fileListLeft: string;
  readonly fileListRight: string;
  readonly fileListOverlay: string;
  readonly fileListStacked: string;
  readonly diffList: string;
  readonly diffScroll: string;
  readonly fileBlock: string;
  readonly empty: string;
  readonly links: string;
  readonly sessionHead: string;
  readonly back: string;
  readonly sessionBody: string;
  readonly sessionList: string;
  readonly sessionPreview: string;
}

export const harnessGitChangesTheme = {
  root: "@container relative flex h-full min-h-0 w-full flex-col overflow-hidden text-xs text-[var(--dcf-harness-fg)]",
  selectors: "flex min-h-8 shrink-0 flex-wrap items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1",
  message: "m-0 shrink-0 border-b border-[var(--dcf-harness-color-border)] px-2 py-1 text-[var(--dcf-harness-fg-muted)]",
  actionError: "m-0 shrink-0 border-b border-[var(--dcf-harness-color-border)] px-2 py-1 text-[var(--dcf-harness-color-text-danger)]",
  body: "flex min-h-0 min-w-0 flex-1 overflow-hidden",
  bodyLeft: "flex-row",
  bodyRight: "flex-row-reverse",
  bodyAuto: "flex-row @max-[640px]:flex-col",
  fileList: "relative flex min-h-0 min-w-0 shrink-0 flex-col border-[var(--dcf-harness-color-border)]",
  fileListLeft: "border-r @max-[640px]:border-r-0 @max-[640px]:border-b",
  fileListRight: "border-l @max-[640px]:border-l-0 @max-[640px]:border-b",
  fileListOverlay:
    "@max-[480px]:absolute @max-[480px]:inset-y-0 @max-[480px]:left-0 @max-[480px]:z-20 @max-[480px]:w-[min(280px,85%)] @max-[480px]:border-r @max-[480px]:border-[var(--dcf-harness-color-border)] @max-[480px]:bg-[var(--dcf-harness-bg)] @max-[480px]:shadow-lg",
  fileListStacked: "@max-[640px]:max-h-[40%] @max-[640px]:w-full",
  diffList: "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
  diffScroll: "min-h-0 flex-1 overflow-auto overscroll-contain",
  fileBlock:
    "min-w-0 data-[expanded=true]:my-1 data-[expanded=true]:border-y data-[expanded=true]:border-[var(--dcf-harness-color-border)]",
  empty: "m-0 p-3 text-[var(--dcf-harness-fg-muted)]",
  links: "inline-flex items-center gap-2",
  sessionHead: "flex min-h-9 shrink-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1",
  back: "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 text-xs text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  sessionBody: "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
  sessionList: "min-h-0 flex-1 overflow-auto",
  sessionPreview: "min-h-0 shrink-0",
} as const satisfies IHarnessGitChangesTheme;
