/** Class slots of the archived conversations section. */
export interface IHarnessWorkspacesArchivedTheme {
  readonly root: string;
  readonly filters: string;
  readonly search: string;
  readonly filter: string;
  readonly groupHead: string;
  readonly cardCount: string;
  readonly rowDate: string;
  readonly rowActions: string;
  readonly showMore: string;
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
  groupHead: "flex min-w-0 flex-wrap items-center justify-end gap-2 border-b border-[var(--dcf-harness-color-border)] px-6 py-3",
  cardCount: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  rowDate: "text-xs text-[var(--dcf-harness-fg-muted)]",
  rowActions: "flex shrink-0 flex-wrap items-center justify-end gap-2",
  showMore: "flex px-6 py-2",
  state: "flex flex-col items-center gap-2 py-8 text-center text-sm text-[var(--dcf-harness-fg-muted)]",
  stateText: "m-0",
  notice: "m-0 flex flex-wrap items-center gap-2 text-xs text-[var(--dcf-harness-fg-muted)]",
  link: "underline",
} as const satisfies IHarnessWorkspacesArchivedTheme;
