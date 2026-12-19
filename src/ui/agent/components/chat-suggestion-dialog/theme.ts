/** Utility classes used by the suggestion dialog. */
export interface IChatSuggestionDialogTheme {
  readonly root: string;
  readonly panel: string;
  readonly header: string;
  readonly title: string;
  readonly closeButton: string;
  readonly description: string;
  readonly suggestion: string;
  readonly actions: string;
  readonly secondaryAction: string;
  readonly primaryAction: string;
  readonly primaryActionDisabled: string;
}

export const chatSuggestionDialogTheme = {
  root: 'dcf-chat-suggestion-dialog fixed inset-0 z-50 flex items-center justify-center bg-gray-950/50 p-4 dark:bg-black/70',
  panel:
    'w-full max-w-lg rounded-xl border border-gray-200 bg-white p-5 text-gray-900 shadow-xl outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:focus-visible:outline-cyan-400',
  header: 'flex items-start justify-between gap-4',
  title: 'm-0 text-lg font-semibold',
  closeButton:
    'inline-flex min-h-6 min-w-6 items-center justify-center rounded-md text-gray-600 outline-none hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:focus-visible:outline-cyan-400',
  description: 'mt-3 text-sm leading-relaxed text-gray-600 dark:text-gray-400',
  suggestion:
    'my-4 rounded-lg border-l-4 border-cyan-600 bg-gray-50 p-3 text-sm leading-relaxed dark:border-cyan-400 dark:bg-gray-800',
  actions: 'mt-5 flex justify-end gap-2',
  secondaryAction:
    'min-h-6 rounded-md border border-gray-400 bg-white px-3 py-1 text-sm font-medium text-gray-800 outline-none hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus-visible:outline-cyan-400',
  primaryAction:
    'min-h-6 rounded-md bg-cyan-700 px-3 py-1 text-sm font-semibold text-white outline-none hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-700 dark:bg-cyan-400 dark:text-gray-950 dark:hover:bg-cyan-300 dark:focus-visible:outline-cyan-300',
  primaryActionDisabled:
    'min-h-6 rounded-md bg-gray-200 px-3 py-1 text-sm font-semibold text-gray-600 outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gray-500 disabled:cursor-not-allowed dark:bg-gray-700 dark:text-gray-300 dark:focus-visible:outline-gray-400',
} as const satisfies IChatSuggestionDialogTheme;
