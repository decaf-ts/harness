/**
 * @module harness-agents/ui/components/rules/theme
 * @description Theme of the rules cards of the Rules tab.
 */
export interface IHarnessAgentsRulesTheme {
  readonly cards: string;
  readonly rowMain: string;
  readonly text: string;
  readonly controls: string;
  readonly size: string;
  readonly error: string;
  readonly hint: string;
  readonly switchCard: string;
}

export const harnessAgentsRulesTheme = {
  cards: "flex flex-col gap-6",
  rowMain: "min-w-0 flex flex-col gap-1",
  text: "m-0 whitespace-pre-wrap break-words text-sm text-[var(--dcf-harness-fg-muted)]",
  controls: "flex flex-wrap items-center justify-end gap-2",
  size: "m-0 px-6 pb-4 text-xs text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 px-6 pb-4 text-xs text-[var(--dcf-harness-color-danger)]",
  hint: "m-0 px-6 pb-4 text-xs text-[var(--dcf-harness-fg-muted)]",
  switchCard: "px-6 py-4",
} as const satisfies IHarnessAgentsRulesTheme;
