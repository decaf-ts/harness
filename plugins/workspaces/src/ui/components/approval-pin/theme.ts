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
  actions: "flex flex-wrap gap-2",
  form: "flex max-w-sm flex-col gap-3 py-3",
  error: "m-0 text-sm text-red-600 dark:text-red-400",
} as const satisfies IApprovalPinTheme;
