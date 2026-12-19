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
  root: 'dcf-chat-reasoning block min-w-0 text-gray-700 dark:text-gray-300',
  trigger:
    'dcf-touch-target flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] dark:text-gray-200 dark:focus-visible:outline-primary-300',
  title: 'font-semibold text-gray-800 dark:text-gray-100',
  meta: 'text-xs text-neutral-600 dark:text-neutral-400',
  streaming: 'text-xs text-success-700 dark:text-success-400',
  content: 'mt-2 border-l-2 border-gray-500 pl-3 dark:border-gray-400',
  text: 'whitespace-pre-wrap text-sm',
  layout: {
    inline: 'inline-block align-middle',
    standalone: 'block',
  },
} as const satisfies IChatReasoningTheme;
