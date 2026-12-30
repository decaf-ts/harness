/**
 * @module harness-chat/ui/components/goal-bar/theme
 * @description Tailwind class map of the goal strip docked above the composer.
 */
/** Utility classes used by the goal bar. */
export interface IHarnessChatGoalBarTheme {
  readonly dock: string;
  readonly card: string;
  readonly bar: string;
  readonly editBar: string;
  readonly goalGlyph: string;
  readonly label: string;
  readonly objective: string;
  readonly error: string;
  readonly actions: string;
  readonly action: string;
  readonly editorWrap: string;
  readonly editorLabel: string;
  readonly editor: string;
}

export const harnessChatGoalBarTheme = {
  dock: 'mx-auto h-auto! w-full min-w-0 max-w-[calc(var(--dcf-chat-width,768px)-16px)]',
  card: 'h-auto! w-full min-w-0 overflow-hidden! rounded-xl! bg-[var(--dcf-harness-bg-1)]!',
  bar: 'flex min-h-9 min-w-0 items-center gap-2.5 px-3 py-1.5 text-[length:calc(var(--dcf-font-size)*13/14)]',
  editBar: 'flex min-h-9 w-full min-w-0 items-end gap-2.5 px-3 py-1.5 text-[length:calc(var(--dcf-font-size)*13/14)]',
  goalGlyph: 'inline-flex size-3.5 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  label: 'shrink-0 whitespace-nowrap font-medium leading-6 text-[var(--dcf-harness-fg)]',
  objective: 'min-w-0 flex-1 break-words leading-5 text-[var(--dcf-harness-fg-muted)]',
  error: 'min-w-0 flex-1 break-words text-[length:calc(var(--dcf-font-size)*12/14)] leading-5 text-[var(--dcf-harness-color-text-danger)]',
  actions: 'flex shrink-0 items-center gap-1.5',
  action:
    'dcf-touch-target-hit inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-transparent p-0 text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-40 forced-colors:forced-color-adjust-auto',
  editorWrap: 'min-w-0 flex-1',
  editorLabel: 'sr-only',
  editor:
    'block max-h-40 min-h-7 w-full! resize-none! rounded-md! border! border-[var(--dcf-harness-color-border)]! bg-[var(--dcf-harness-bg-2)]! px-2! py-1! text-[length:calc(var(--dcf-font-size)*13/14)]! leading-5! text-[var(--dcf-harness-fg)]! shadow-none! focus:border-[var(--dcf-harness-alias-border-focus)]! focus:ring-3! focus:ring-[var(--dcf-harness-alias-border-focus)]/20! focus:outline-hidden!',
} as const satisfies IHarnessChatGoalBarTheme;
