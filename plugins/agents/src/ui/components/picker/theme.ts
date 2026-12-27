/**
 * @module harness-agents/ui/components/picker/theme
 * @description Theme of the tools and skills window.
 */

/**
 * @description Class slots of the tools and skills window
 * @interface IHarnessAgentsPickerTheme
 * @property {string} root - the list and what is over it.
 * @property {string} filters - the way of the list and the search.
 * @property {string} mode - the select of the way of the tools list.
 * @property {string} hint - what an empty choice means.
 * @property {string} search - the search field.
 * @property {string} empty - no result for the search.
 * @property {string} footer - the buttons of the footer.
 */
export interface IHarnessAgentsPickerTheme {
  readonly root: string;
  readonly filters: string;
  readonly mode: string;
  readonly hint: string;
  readonly search: string;
  readonly empty: string;
  readonly footer: string;
}

export const harnessAgentsPickerTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  filters: "flex min-w-0 flex-wrap items-center gap-2",
  mode: "min-w-[12rem]",
  hint: "m-0 min-w-0 flex-1 text-xs text-[var(--dcf-harness-fg-muted)]",
  search: "min-w-0 flex-1",
  empty: "m-0 py-4 text-sm text-[var(--dcf-harness-fg-muted)]",
  footer: "flex w-full flex-wrap items-center gap-2",
} as const satisfies IHarnessAgentsPickerTheme;
