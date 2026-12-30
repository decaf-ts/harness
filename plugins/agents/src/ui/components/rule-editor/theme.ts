/**
 * @module harness-agents/ui/components/rule-editor/theme
 * @description Theme of the rule editor window.
 */
export interface IHarnessAgentsRuleEditorTheme {
  readonly form: string;
  readonly field: string;
  readonly control: string;
  readonly help: string;
  readonly error: string;
  readonly checks: string;
}

export const harnessAgentsRuleEditorTheme = {
  form: "flex flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  field: "flex flex-col gap-1",
  control: "w-full",
  help: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs text-[var(--dcf-harness-color-danger)]",
  checks: "flex flex-col gap-2",
} as const satisfies IHarnessAgentsRuleEditorTheme;
