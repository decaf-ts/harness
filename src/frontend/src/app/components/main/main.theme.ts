/**
 * @module app/components/main/main.theme
 * @description Tailwind class map of the main component.
 */
export interface IMainTheme {
  /** Cards of the section, one under the other. */
  readonly cards: string;
  readonly body: string;
  /** Content of a section drawn by a component of its own, which has no space over it. */
  readonly component: string;
  readonly offText: string;
  readonly offRow: string;
  readonly error: string;
  readonly state: string;
  readonly stateText: string;
  readonly contentEnter: string;
  readonly contentLeave: string;
}

export const mainTheme = {
  cards: 'flex w-full flex-col gap-6',
  body: 'flex w-full flex-col',
  component: 'w-full pt-6',
  offRow: 'border-b-0!',
  offText: 'm-0 px-6 pt-4 text-[var(--dcf-harness-fg)]',
  error: 'flex flex-wrap items-center justify-between gap-3 mx-6 mt-0 mb-4 rounded-lg border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] px-3 py-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  state: 'flex flex-col items-center gap-2 px-6 py-6 text-center',
  stateText: 'text-[var(--dcf-harness-fg)]',
  contentEnter: 'animate-[dcfh-fade-in_150ms_ease-out_both]',
  contentLeave: 'animate-[dcfh-fade-out_100ms_ease-out_both]',
} as const satisfies IMainTheme;
