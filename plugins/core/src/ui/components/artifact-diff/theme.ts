/**
 * @module harness-core/ui/components/artifact-diff/theme
 * @description Tailwind class slots of the inline text diff.
 */
export interface IArtifactDiffTheme {
  readonly root: string;
  /** Header row, drawn when `showHeader` is on. */
  readonly header: string;
  /** Header caption. */
  readonly caption: string;
  /** Wrapper of the two line counts. */
  readonly stats: string;
  /** One line count. */
  readonly stat: string;
  readonly statAdded: string;
  readonly statRemoved: string;
  /** Notice of two equal texts, drawn when `showHeader` is on. */
  readonly empty: string;
  readonly inline: string;
  readonly line: string;
  readonly lineState: Readonly<Record<"equal" | "added" | "removed", string>>;
  readonly number: string;
  readonly sign: string;
  readonly text: string;
  readonly sr: string;
}

export const artifactDiffTheme = {
  root: "min-w-0 overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]",
  header: "flex min-w-0 flex-wrap items-center gap-3 border-b border-[var(--dcf-harness-color-border)] px-3 py-2",
  caption: "min-w-0 flex-1 text-sm font-semibold",
  stats: "inline-flex items-center gap-2",
  stat: "inline-flex items-center gap-1 font-mono text-xs",
  statAdded: "text-[var(--dcf-harness-color-text-success)] forced-colors:text-[Highlight]",
  statRemoved: "text-[var(--dcf-harness-color-text-danger)] forced-colors:text-[Mark]",
  empty: "m-0 flex items-center gap-2 px-3 py-5 text-sm text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]",
  inline: "font-mono text-xs",
  line: "grid min-h-5 grid-cols-[2.5rem_2.5rem_1rem_minmax(0,1fr)] gap-1 whitespace-pre-wrap break-words px-1 leading-[calc(var(--dcf-font-size)*20/14)]",
  lineState: {
    equal: "text-[var(--dcf-harness-fg)] forced-colors:text-[CanvasText]",
    added:
      "bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-success)] forced-colors:bg-[Canvas] forced-colors:text-[Highlight]",
    removed:
      "bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)] forced-colors:bg-[Canvas] forced-colors:text-[Mark]",
  },
  number: "select-none text-right text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]",
  sign: "text-center font-semibold",
  text: "min-w-0 break-words",
  sr: "sr-only",
} as const satisfies IArtifactDiffTheme;
