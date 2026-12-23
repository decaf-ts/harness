/**
 * @module harness-workspaces/ui/components/approval-pin/theme
 * @description Classes of the approval PIN row.
 */
export interface IApprovalPinTheme {
  readonly actions: string;
  readonly form: string;
  readonly error: string;
}

/** Tailwind classes of the approval PIN row. */
export const approvalPinTheme = {
  actions: "flex flex-wrap justify-end gap-2",
  form: "border-t border-[var(--dcf-harness-color-border)]",
  error: "m-0 px-6 py-3 text-sm text-red-600 dark:text-red-400",
} as const satisfies IApprovalPinTheme;
