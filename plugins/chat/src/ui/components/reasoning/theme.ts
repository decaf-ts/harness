/** Tailwind class slots for the reasoning disclosure. */
export interface IChatReasoningTheme {
  readonly root: string;
  readonly trigger: string;
  readonly title: string;
  readonly meta: string;
  readonly streaming: string;
  readonly content: string;
  readonly text: string;
  readonly layout: Readonly<{ inline: string; standalone: string }>;
}

/** Tailwind theme for the reasoning disclosure. */
export const chatReasoningTheme = {
  root: 'dcf-chat-reasoning block min-w-0 text-[var(--dcf-harness-fg)]',
  trigger:
    'dcf-touch-target flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] text-[var(--dcf-harness-fg-muted)]',
  title: 'font-semibold text-[var(--dcf-harness-fg)]',
  meta: 'text-xs text-[var(--dcf-harness-fg-muted)]',
  streaming: 'text-xs text-[var(--dcf-harness-color-text-success)]',
  content: 'mt-2 border-l-2 border-[var(--dcf-harness-color-border)] pl-3',
  text: 'whitespace-pre-wrap text-sm',
  layout: {
    inline: 'inline-block align-middle',
    standalone: '',
  },
} as const satisfies IChatReasoningTheme;
