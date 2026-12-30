/**
 * @module harness-git/ui/components/session/theme
 * @description Tailwind class map of the session lens.
 */

/** Class slots of the session lens. */
export interface IHarnessGitSessionTheme {
  readonly root: string;
  readonly filters: string;
  readonly filter: string;
  readonly filterActive: string;
  readonly list: string;
  readonly empty: string;
  readonly path: string;
  readonly row: string;
  readonly rowSelected: string;
  readonly kind: string;
  readonly flag: string;
  readonly error: string;
  readonly meta: string;
}

export const harnessGitSessionTheme = {
  root: "flex min-h-0 flex-1 flex-col",
  filters: "flex flex-wrap gap-1 px-2 py-1.5",
  filter:
    "cursor-pointer rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-0.5 text-xs text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  filterActive: "bg-[var(--dcf-harness-interactive-hover)] text-[var(--dcf-harness-fg)]!",
  list: "min-h-0 flex-1 overflow-auto overscroll-contain",
  empty: "p-4 text-center text-xs text-[var(--dcf-harness-fg-muted)]",
  path: "truncate px-3 pt-2 font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  row: "flex w-full cursor-pointer items-center gap-2 bg-transparent px-3 py-1 text-left text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  rowSelected: "bg-[var(--dcf-harness-interactive-hover)]",
  kind: "shrink-0 rounded border border-[var(--dcf-harness-color-border)] px-1.5 text-[length:calc(var(--dcf-font-size)*11/14)]",
  flag: "text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  error: "text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-color-text-danger)]",
  meta: "ml-auto flex shrink-0 gap-2 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessGitSessionTheme;
