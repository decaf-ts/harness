/** Class slots of the archived conversations section. */
export interface IHarnessWorkspacesArchivedTheme {
  readonly root: string;
  readonly filters: string;
  readonly search: string;
  readonly filter: string;
  readonly card: string;
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly cardCount: string;
  readonly row: string;
  readonly rowMain: string;
  readonly rowTitle: string;
  readonly rowDate: string;
  readonly rowActions: string;
  readonly state: string;
  readonly stateText: string;
  readonly notice: string;
  readonly link: string;
}

/** Theme of the archived conversations section. */
export const workspacesArchivedTheme = {
  root: "flex w-full flex-col gap-4",
  filters: "flex flex-wrap items-end gap-2",
  search: "min-w-0 flex-1",
  filter: "w-56 shrink-0",
  card: "flex flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] p-4",
  cardHead: "flex min-w-0 flex-wrap items-center gap-2",
  cardTitle: "m-0 min-w-0 flex-1 truncate text-sm font-medium text-[var(--dcf-harness-fg)]",
  cardCount: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  row: "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 py-2 sm:flex-nowrap",
  rowMain: "flex min-w-0 flex-1 flex-col gap-0.5",
  rowTitle: "m-0 truncate text-sm text-[var(--dcf-harness-fg)]",
  rowDate: "text-xs text-[var(--dcf-harness-fg-muted)]",
  rowActions: "ml-auto flex shrink-0 items-center gap-2",
  state: "flex flex-col items-center gap-2 py-8 text-center text-sm text-[var(--dcf-harness-fg-muted)]",
  stateText: "m-0",
  notice: "m-0 flex flex-wrap items-center gap-2 text-xs text-[var(--dcf-harness-fg-muted)]",
  link: "underline",
} as const satisfies IHarnessWorkspacesArchivedTheme;
