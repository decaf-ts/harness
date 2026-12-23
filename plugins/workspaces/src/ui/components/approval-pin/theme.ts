/**
 * @module harness-workspaces/ui/components/approval-pin/theme
 * @description Classes of the approval PIN rows.
 */
export interface IApprovalPinTheme {
  readonly row: string;
  readonly actions: string;
  readonly form: string;
  readonly error: string;
}

/** Tailwind classes of the approval PIN rows. */
export const approvalPinTheme = {
  // The rows follow those of the form above them, in the same card.
  row: "!border-b-0 border-t",
  actions: "flex flex-wrap justify-end gap-2",
  form: "flex flex-col items-center gap-3",
  error: "m-0 px-6 py-3 text-sm text-red-600 dark:text-red-400",
} as const satisfies IApprovalPinTheme;
