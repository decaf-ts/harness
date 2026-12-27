/**
 * @module harness-agents/ui/components/reserves/theme
 * @description Theme of the reserves window.
 */

/**
 * @description Class slots of the reserves window
 * @interface IHarnessAgentsReservesTheme
 * @property {string} hint - what the two reserves are for.
 * @property {string} body - the two reserves, one over the other.
 * @property {string} reserve - one reserve with its heading.
 * @property {string} heading - the heading of a reserve.
 * @property {string} error - the refusal of a reserve.
 * @property {string} footer - the buttons of the footer.
 */
export interface IHarnessAgentsReservesTheme {
  readonly hint: string;
  readonly body: string;
  readonly reserve: string;
  readonly heading: string;
  readonly error: string;
  readonly footer: string;
}

export const harnessAgentsReservesTheme = {
  hint: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  body: "mt-3 flex flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  reserve: "flex flex-col gap-2",
  heading: "m-0 text-sm font-medium text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessAgentsReservesTheme;
