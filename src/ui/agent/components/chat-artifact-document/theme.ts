/** @module agent/components/chat-artifact-document/theme */
import type { AgentChatArtifactDocumentStatus, AgentChatArtifactKind } from '../../types';

export interface IChatArtifactDocumentTheme {
  readonly root: string;
  readonly header: string;
  readonly tool: string;
  readonly toolName: string;
  readonly status: string;
  readonly statusState: Readonly<Record<AgentChatArtifactDocumentStatus, string>>;
  readonly error: string;
  readonly errorIcon: string;
  readonly errorMessage: string;
  readonly retry: string;
  readonly preview: string;
  readonly previewHeader: string;
  readonly kind: string;
  readonly kindState: Readonly<Record<AgentChatArtifactKind, string>>;
  readonly title: string;
  readonly version: string;
  readonly image: string;
  readonly content: string;
  readonly empty: string;
  readonly placeholder: string;
}

export const chatArtifactDocumentTheme = {
  root: 'dcf-agent-artifact-document flex min-w-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  header:
    'flex min-w-0 items-center gap-2 border-b border-gray-200 px-3 py-2 text-xs dark:border-gray-700 forced-colors:border-[CanvasText]',
  tool: 'inline-flex min-w-0 items-center gap-1 text-gray-600 dark:text-gray-300 forced-colors:text-[CanvasText]',
  toolName:
    'truncate rounded bg-gray-100 px-1.5 py-0.5 font-mono text-gray-800 dark:bg-gray-800 dark:text-gray-100 forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  status:
    'ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[0.68rem] font-semibold capitalize',
  statusState: {
    pending:
      'border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300 forced-colors:border-[CanvasText] forced-colors:text-[CanvasText]',
    loading:
      'border-primary-500 text-primary-700 dark:border-primary-400 dark:text-primary-300 forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    succeeded:
      'border-green-600 text-green-700 dark:border-green-400 dark:text-green-300 forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    failed:
      'border-red-600 text-red-700 dark:border-red-400 dark:text-red-300 forced-colors:border-[Mark] forced-colors:text-[Mark]',
  },
  error:
    'flex min-w-0 items-start gap-2 bg-red-50 p-3 text-red-900 dark:bg-red-950 dark:text-red-100 forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
  errorIcon: 'mt-1 shrink-0',
  errorMessage: 'm-0 min-w-0 flex-1 text-sm',
  retry:
    'dcf-touch-target min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 dark:focus-visible:outline-primary-300 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  preview: 'min-w-0',
  previewHeader:
    'flex min-w-0 items-center gap-2 border-b border-gray-100 px-3 py-2 dark:border-gray-800 forced-colors:border-[CanvasText]',
  kind: 'rounded-full border px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wide',
  kindState: {
    text: 'border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300 forced-colors:border-[CanvasText] forced-colors:text-[CanvasText]',
    code: 'border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300 forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    image:
      'border-primary-500 text-primary-700 dark:border-primary-400 dark:text-primary-300 forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
    sheet:
      'border-success-600 text-success-700 dark:border-success-400 dark:text-success-300 forced-colors:border-[Highlight] forced-colors:text-[Highlight]',
  },
  title: 'my-0 min-w-0 flex-1 truncate text-sm font-semibold',
  version: 'shrink-0 text-xs text-gray-500 dark:text-gray-400',
  image: 'mx-auto block max-h-[28rem] max-w-full object-contain p-3',
  content:
    'm-0 max-h-[28rem] min-w-0 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-sm leading-relaxed',
  empty:
    'm-0 px-3 py-5 text-sm text-gray-500 dark:text-gray-400 forced-colors:text-[CanvasText]',
  placeholder:
    'flex min-h-20 items-center gap-2 px-3 py-4 text-sm text-gray-500 dark:text-gray-400 forced-colors:text-[CanvasText]',
} as const satisfies IChatArtifactDocumentTheme;
