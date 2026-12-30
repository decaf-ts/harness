/**
 * @module harness-usage/ui/components/account/theme
 * @description Class map of the Account group.
 */

/** Class slots of the group. */
export interface IHarnessUsageAccountTheme {
  readonly rows: string;
  readonly label: string;
  readonly number: string;
  readonly critical: string;
  readonly warning: string;
}

export const harnessUsageAccountTheme = {
  rows: "flex flex-col gap-1",
  // A long quota or model name is cut with an ellipsis before the number.
  label: "min-w-0 flex-1 truncate text-[var(--dcf-harness-fg-muted)]",
  number: "shrink-0 text-right text-[var(--dcf-harness-fg)]",
  critical: "text-[var(--dcf-harness-color-text-danger)]",
  warning: "text-[var(--dcf-harness-color-text-warning)]",
} as const satisfies IHarnessUsageAccountTheme;
