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
  /** Horizontal scroll of the lines when wrapping is off. */
  readonly noWrap: string;
  /** Grid of two columns, previous left and current right. */
  readonly split: string;
  readonly splitRow: string;
  readonly line: string;
  /** Columns of an inline line without the `+` action. */
  readonly lineCols: string;
  /** Columns of an inline line with the round `+` action at the left. */
  readonly lineColsAction: string;
  readonly lineWrap: string;
  readonly lineNoWrap: string;
  /** One side of a side-by-side row. */
  readonly cell: string;
  readonly cellCols: string;
  readonly cellColsAction: string;
  readonly lineState: Readonly<Record<"equal" | "added" | "removed", string>>;
  readonly barAdded: string;
  readonly barRemoved: string;
  /** A line inside the open comment range (anchor to shift-clicked line). */
  readonly lineRange: string;
  /** Footer drawn under the line whose action is open. */
  readonly footer: string;
  /** Round `+` of a line. */
  readonly action: string;
  readonly actionActive: string;
  readonly number: string;
  /** Line number button when the diff has line comments. */
  readonly numberButton: string;
  /** Line number button inside the marked range. */
  readonly numberSelected: string;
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
  noWrap: "overflow-x-auto",
  split: "grid grid-cols-2",
  splitRow: "grid grid-cols-2",
  line: "grid min-h-5 gap-1 px-1 leading-[calc(var(--dcf-font-size)*20/14)]",
  lineCols: "grid-cols-[2.5rem_2.5rem_1rem_minmax(0,1fr)]",
  lineColsAction: "group grid-cols-[1.25rem_2.5rem_2.5rem_1rem_minmax(0,1fr)]",
  lineWrap: "whitespace-pre-wrap break-words",
  lineNoWrap: "w-max min-w-full whitespace-pre break-normal",
  cell: "grid min-h-5 gap-1 px-1 leading-[calc(var(--dcf-font-size)*20/14)]",
  cellCols: "grid-cols-[2.5rem_1rem_minmax(0,1fr)]",
  cellColsAction: "group grid-cols-[1.25rem_2.5rem_1rem_minmax(0,1fr)]",
  lineState: {
    equal: "text-[var(--dcf-harness-fg)] forced-colors:text-[CanvasText]",
    added:
      "bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-success)] forced-colors:bg-[Canvas] forced-colors:text-[Highlight]",
    removed:
      "bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)] forced-colors:bg-[Canvas] forced-colors:text-[Mark]",
  },
  barAdded: "border-l-[3px] border-l-[var(--dcf-harness-color-text-success)]",
  barRemoved: "border-l-[3px] border-l-[var(--dcf-harness-color-text-danger)]",
  lineRange: "ring-1 ring-inset ring-[var(--dcf-harness-color-brand-primary)]",
  footer: "col-span-2 border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-2 font-sans",
  action:
    "inline-flex size-4 shrink-0 cursor-pointer items-center justify-center self-start rounded-full border-0 bg-[var(--dcf-harness-color-brand-primary)] p-0 text-white opacity-0 outline-hidden hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] group-hover:opacity-100 group-focus-within:opacity-100",
  actionActive: "opacity-100",
  number: "select-none text-right text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]",
  numberButton:
    "w-full min-w-0 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-right text-[var(--dcf-harness-fg-muted)] outline-hidden hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] forced-colors:text-[CanvasText]",
  numberSelected: "font-semibold text-[var(--dcf-harness-color-brand-primary)] forced-colors:text-[Highlight]",
  sign: "text-center font-semibold",
  text: "min-w-0 break-words",
  sr: "sr-only",
} as const satisfies IArtifactDiffTheme;
