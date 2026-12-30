/**
 * @module app/components/main/main.theme
 * @description Tailwind class map of the main component.
 */
export interface IMainTheme {
  /** Cards of the section, one under the other. */
  readonly cards: string;
  /** Holds the settings screen and what covers it while a plugin is turned on or off. */
  readonly screen: string;
  /** Cover of the locked screen, with its loading state. */
  readonly busy: string;
  /** The same region while nothing is locked: empty, kept so that its text is announced. */
  readonly idle: string;
  /** Centres the spinner and its text in the locked screen. */
  readonly busyBox: string;
  readonly body: string;
  /** Content of a section drawn by a component of its own, which has no space over it. */
  readonly component: string;
  readonly offText: string;
  readonly offRow: string;
  readonly state: string;
  readonly stateText: string;
  readonly contentEnter: string;
  readonly contentLeave: string;
}

export const mainTheme = {
  cards: 'flex w-full flex-col gap-6',
  screen: 'relative',
  busy: 'absolute inset-0 z-10 flex items-start justify-center bg-gray-50/60 dark:bg-gray-950/60',
  idle: 'sr-only',
  busyBox: 'sticky top-1/2 mt-[30vh] flex flex-col items-center gap-2',
  body: 'flex w-full flex-col',
  component: 'w-full pt-6',
  offRow: 'border-b-0!',
  offText: 'm-0 px-6 pt-4 text-[var(--dcf-harness-fg)]',
  state: 'flex flex-col items-center gap-2 px-6 py-6 text-center',
  stateText: 'text-[var(--dcf-harness-fg)]',
  contentEnter: 'animate-[dcf-fade-in_150ms_ease-out_both]',
  contentLeave: 'animate-[dcf-fade-out_100ms_ease-out_both]',
} as const satisfies IMainTheme;
