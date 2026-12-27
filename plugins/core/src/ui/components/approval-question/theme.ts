/**
 * @module harness-core/ui/components/approval-question/theme
 * @description Classes of the shared approval question.
 */
export interface IHarnessApprovalQuestionTheme {
  readonly root: string;
  readonly actions: string;
}

/** Tailwind classes of the approval question. */
export const harnessApprovalQuestionTheme = {
  root: "flex flex-col gap-2",
  actions: "flex items-center gap-2",
} as const satisfies IHarnessApprovalQuestionTheme;
