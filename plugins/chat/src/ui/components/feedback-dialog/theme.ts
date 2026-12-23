/**
 * @module harness-chat/ui/components/feedback-dialog/theme
 * @description Tailwind class map of the session feedback dialog.
 */
/** Utility classes used by the session feedback dialog. */
export interface IHarnessFeedbackDialogTheme {
  readonly body: string;
  readonly categories: string;
  readonly chip: string;
  readonly chipActive: string;
  readonly footer: string;
  readonly submit: string;
}

export const harnessFeedbackDialogTheme = {
  body: 'flex min-w-0 flex-col gap-4',
  categories: 'flex flex-wrap gap-1.5',
  chip: 'inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--dcf-harness-color-border)] bg-transparent px-2.5 py-1 text-xs text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50',
  chipActive:
    'inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] px-2.5 py-1 text-xs text-[var(--dcf-harness-fg)] outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50',
  footer: 'flex justify-end gap-2',
  submit:
    'inline-flex min-h-6 items-center justify-center rounded-lg bg-[var(--dcf-harness-color-primary)] px-3 py-1.5 text-xs font-medium text-[var(--dcf-harness-color-primary-contrast)] outline-hidden hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50',
} as const satisfies IHarnessFeedbackDialogTheme;
