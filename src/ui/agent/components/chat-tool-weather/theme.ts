/** Tailwind class slots used by the chat weather tool. */
export interface IChatToolWeatherTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly location: string;
  readonly condition: string;
  readonly loading: string;
  readonly error: string;
  readonly temperatures: string;
  readonly temperature: string;
}

/** Theme slots for the chat weather tool. */
export const chatToolWeatherTheme = {
  root: 'dcf-chat-tool-weather block min-w-0 rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-3 text-[var(--dcf-harness-fg)] shadow-theme-xs',
  header: 'flex items-center gap-3',
  heading: 'flex min-w-0 flex-col',
  location: 'text-sm font-semibold text-[var(--dcf-harness-fg)]',
  condition: 'text-sm text-[var(--dcf-harness-fg-muted)]',
  loading: 'flex items-center gap-2 py-2 text-sm text-[var(--dcf-harness-fg-muted)]',
  error:
    'my-2 rounded-lg border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] p-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  temperatures:
    'mt-3 flex items-center gap-5 border-t border-[var(--dcf-harness-color-border)] pt-2',
  temperature: 'flex flex-1 flex-col text-xs text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IChatToolWeatherTheme;
