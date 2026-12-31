/**
 * @module harness-git/ui/components/graph/theme
 * @description Tailwind class map of the Git Graph table.
 */

/** Class slots of the graph table. */
export interface IHarnessGitGraphTheme {
  readonly root: string;
  readonly toolbar: string;
  readonly refresh: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly head: string;
  readonly headCell: string;
  readonly dateCell: string;
  readonly row: string;
  readonly rowHead: string;
  readonly rowSelected: string;
  readonly graphCell: string;
  readonly descriptionCell: string;
  readonly refs: string;
  readonly ref: string;
  readonly refCurrent: string;
  readonly refTag: string;
  readonly subject: string;
  readonly dateCellBody: string;
  readonly authorCell: string;
  readonly hashCell: string;
  readonly details: string;
  readonly detailLabel: string;
  readonly detailValue: string;
  readonly message: string;
  readonly copy: string;
  readonly more: string;
  readonly empty: string;
  readonly error: string;
  readonly rail: readonly string[];
}

export const harnessGitGraphTheme = {
  root: "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden text-xs text-[var(--dcf-harness-fg)]",
  toolbar: "flex min-h-9 shrink-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1",
  refresh:
    "inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  tableWrap: "min-h-0 flex-1 overflow-auto overscroll-contain",
  table: "w-full min-w-0 border-collapse text-left text-xs",
  head: "sticky top-0 z-10 bg-[var(--dcf-harness-color-bg-elevated)] text-[length:calc(var(--dcf-font-size)*10/14)] uppercase text-[var(--dcf-harness-fg-muted)]",
  headCell: "h-7 px-2 font-semibold",
  dateCell: "w-28 whitespace-nowrap px-2 @max-[560px]:hidden",
  row: "cursor-pointer border-b border-[var(--dcf-harness-color-border)] align-middle hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  rowHead: "bg-[var(--dcf-harness-interactive-hover)]",
  rowSelected: "bg-[var(--dcf-harness-interactive-hover)]",
  graphCell: "w-20 p-0 align-middle",
  descriptionCell: "min-w-0 px-2 py-1 align-middle",
  refs: "mb-0.5 flex min-w-0 flex-wrap items-center gap-1",
  ref: "inline-flex shrink-0 items-center rounded border border-[var(--dcf-harness-color-border)] px-1 text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg-muted)]",
  refCurrent: "border-[var(--dcf-harness-color-brand-primary)] bg-[var(--dcf-harness-color-brand-primary)] text-white",
  refTag: "text-amber-700 dark:text-amber-300",
  subject: "block max-w-[28rem] truncate text-xs",
  dateCellBody: "whitespace-nowrap px-2 py-1 align-middle text-[var(--dcf-harness-fg-muted)] @max-[560px]:hidden",
  authorCell: "max-w-32 truncate px-2 py-1 align-middle text-[var(--dcf-harness-fg-muted)] @max-[560px]:hidden",
  hashCell: "whitespace-nowrap px-2 py-1 align-middle font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  details: "shrink-0 border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-2",
  detailLabel: "text-[length:calc(var(--dcf-font-size)*10/14)] uppercase text-[var(--dcf-harness-fg-muted)]",
  detailValue: "break-all font-mono text-[length:calc(var(--dcf-font-size)*11/14)]",
  message: "m-0 whitespace-pre-wrap text-xs",
  copy: "cursor-pointer rounded border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-0.5 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  more: "m-2 cursor-pointer rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-1 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50",
  empty: "m-0 p-3 text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 p-3 text-[var(--dcf-harness-color-text-danger)]",
  rail: [
    "text-primary-500 dark:text-primary-300",
    "text-emerald-600 dark:text-emerald-400",
    "text-amber-600 dark:text-amber-400",
    "text-sky-600 dark:text-sky-400",
    "text-red-600 dark:text-red-400",
  ],
} as const satisfies IHarnessGitGraphTheme;
