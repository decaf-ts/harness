/** Class slots of the provider list: only what the settings section and its rows do not give. */
export interface IHarnessProvidersListTheme {
  /** Helper of a row: an address has no spaces to break on. */
  readonly detail: string;
  /** Badges and buttons of a row. */
  readonly actions: string;
  readonly badge: string;
  readonly success: string;
  readonly error: string;
  /** A failure of the section itself, which no row holds: it takes the inset of the rows. */
  readonly sectionError: string;
  readonly text: string;
  readonly pinned: string;
  readonly footer: string;
}

/** Tailwind classes of the provider list. */
export const harnessProvidersListTheme = {
  detail: "m-0 text-xs [overflow-wrap:anywhere] text-[var(--dcf-harness-fg-muted)]",
  actions: "flex flex-wrap items-center justify-end gap-2",
  badge:
    "rounded-full border border-[var(--dcf-harness-color-border)] px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-[var(--dcf-harness-fg-muted)]",
  success: "m-0 text-xs text-[var(--dcf-harness-color-text-success)]",
  error: "m-0 text-xs text-[var(--dcf-harness-color-text-danger)]",
  sectionError: "m-0 px-6 py-3 text-xs text-[var(--dcf-harness-color-text-danger)]",
  text: "m-0 text-sm break-words text-[var(--dcf-harness-fg)]",
  pinned:
    "mt-3 mb-0 flex max-h-48 list-disc flex-col gap-1 overflow-y-auto pl-5 text-sm",
  footer: "flex w-full flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessProvidersListTheme;
