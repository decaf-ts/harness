/**
 * @description Tailwind class slots rendered by the chat progress component.
 * @property {string} root - Status region surface, spacing and default palette.
 * @property {string} row - Progress label and state indicator layout.
 * @property {string} icon - Running indicator surface and forced-colors treatment.
 * @property {string} iconDone - Mutually exclusive completed indicator state.
 * @property {string} spinner - Spinner size and alignment.
 * @property {string} doneIcon - Completed icon size and semantic color.
 * @property {string} label - Progress label typography and wrapping.
 * @property {string} percent - Percentage output typography.
 * @property {string} track - Progress track geometry and palette.
 * @property {string} fill - Running progress fill and reduced-motion transition.
 * @property {string} fillDone - Completed progress fill and forced-colors treatment.
 * @property {string} message - Optional event message text.
 * @property {string} empty - Empty-state card spacing and reset utilities.
 * @interface IChatProgressTheme
 * @memberOf module:agent/components/chat-progress/theme
 */
export interface IChatProgressTheme {
  readonly root: string;
  readonly row: string;
  readonly icon: string;
  readonly iconDone: string;
  readonly spinner: string;
  readonly doneIcon: string;
  readonly label: string;
  readonly percent: string;
  readonly track: string;
  readonly fill: string;
  readonly fillDone: string;
  readonly message: string;
  readonly empty: string;
}

/**
 * @description Tailwind classes consumed by the chat progress template.
 * @const chatProgressTheme
 * @type {IChatProgressTheme}
 * @memberOf module:agent/components/chat-progress/theme
 */
export const chatProgressTheme = {
  root: 'dcf-chat-progress flex min-w-0 flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-2 text-[var(--dcf-harness-fg)]',
  row: 'flex min-w-0 items-center gap-2',
  icon: 'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-warning)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-color-warning)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  iconDone:
    'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-success)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-color-text-success)] forced-colors:border-[Highlight] forced-colors:bg-[Canvas] forced-colors:text-[Highlight]',
  spinner: 'h-4 w-4',
  doneIcon: 'h-4 w-4 text-[var(--dcf-harness-color-text-success)]',
  label: 'min-w-0 flex-1 break-words text-sm font-medium text-[var(--dcf-harness-fg)]',
  percent: 'ml-auto shrink-0 font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  track:
    'h-1 min-w-0 overflow-hidden rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas]',
  fill: 'block h-full rounded-full bg-[var(--dcf-harness-color-primary)] transition-[width] duration-200 motion-reduce:transition-none',
  fillDone:
    'block h-full rounded-full bg-[var(--dcf-harness-color-success)] transition-[width] duration-200 motion-reduce:transition-none forced-colors:bg-[Highlight]',
  message: 'm-0 break-words text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)]',
  empty: 'm-0 border-0! bg-transparent! p-0! shadow-none!',
} as const satisfies IChatProgressTheme;
