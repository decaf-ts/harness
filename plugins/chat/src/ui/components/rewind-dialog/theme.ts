/**
 * @module harness-chat/ui/components/rewind-dialog/theme
 * @description Tailwind class slots of the question asked before a rewind.
 */

/** Class slots of the rewind dialog; the frame, the title and the body spacing are those of the harness modal. */
export interface IChatRewindDialogTheme {
  readonly body: string;
  readonly facts: string;
  readonly fact: string;
  readonly quoteLabel: string;
  readonly quote: string;
}

/** Theme of the rewind dialog; the footer row, aligned to the end, is the modal's. */
export const chatRewindDialogTheme = {
  body: 'm-0',
  facts: 'mt-3 mb-0 flex list-none flex-col gap-2 p-0',
  fact: 'font-semibold',
  quoteLabel: 'mt-4 mb-1 font-semibold',
  quote: 'm-0 border-l-2 border-[var(--dcf-harness-color-border)] pl-3 text-[var(--dcf-harness-fg)]',
} as const satisfies IChatRewindDialogTheme;
