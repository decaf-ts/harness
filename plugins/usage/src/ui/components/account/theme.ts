/**
 * @module harness-usage/ui/components/account/theme
 * @description Class map of the Account group.
 */

/** Class slots of the group. */
export interface IHarnessUsageAccountTheme {
  readonly rows: string;
  readonly critical: string;
  readonly warning: string;
}

export const harnessUsageAccountTheme = {
  rows: "flex flex-col gap-1",
  critical: "text-[var(--dcf-harness-color-text-danger)]",
  warning: "text-[var(--dcf-harness-color-text-warning)]",
} as const satisfies IHarnessUsageAccountTheme;
