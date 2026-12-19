/** @module agent/components/chat-artifact-console/theme */
import type { AgentChatConsoleLevel } from '../../types';

export interface IChatArtifactConsoleTheme {
  readonly root: string;
  readonly handle: string;
  readonly grip: string;
  readonly header: string;
  readonly title: string;
  readonly count: string;
  readonly clear: string;
  readonly body: string;
  readonly row: string;
  readonly level: string;
  readonly time: string;
  readonly text: string;
  readonly empty: string;
  readonly levelState: Readonly<Record<AgentChatConsoleLevel, string>>;
}

export const chatArtifactConsoleTheme = {
  root: 'dcf-agent-artifact-console flex min-h-12 min-w-0 flex-col overflow-hidden rounded-xl border border-gray-700 bg-gray-950 text-gray-100 dark:border-gray-600 dark:bg-black dark:text-gray-100 forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  handle:
    'flex min-h-6 shrink-0 cursor-ns-resize touch-none items-center justify-center border-b border-gray-700 bg-gray-800 focus-visible:outline-2 focus-visible:outline-primary-400 focus-visible:outline-offset-[-2px] dark:border-gray-600 dark:bg-gray-900 forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:focus-visible:outline-[Highlight]',
  grip: 'h-1 w-8 rounded-full bg-gray-400 dark:bg-gray-500 forced-colors:bg-[CanvasText]',
  header:
    'flex min-h-9 min-w-0 items-center gap-2 border-b border-gray-700 bg-gray-800 px-2 text-xs text-gray-200 dark:border-gray-600 dark:bg-gray-900 forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  title: 'font-semibold',
  count: 'font-mono text-[0.68rem] text-gray-400',
  clear:
    'dcf-touch-target ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-gray-600 bg-transparent px-2 text-xs text-gray-200 hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-primary-400 focus-visible:outline-offset-2 dark:border-gray-500 dark:text-gray-100 dark:hover:bg-gray-800 forced-colors:border-[CanvasText] forced-colors:text-[CanvasText] forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  body: 'min-h-0 flex-1 overflow-auto py-1',
  row: 'flex min-w-0 items-baseline gap-2 px-2 py-0.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words',
  level:
    'w-10 shrink-0 text-[0.6rem] font-semibold uppercase tracking-wide',
  time: 'shrink-0 text-[0.64rem] text-gray-400',
  text: 'min-w-0 flex-1',
  empty: 'm-0 px-2 py-3 text-xs text-gray-400',
  levelState: {
    log: 'text-gray-100 forced-colors:text-[CanvasText]',
    info: 'text-teal-200 forced-colors:text-[Highlight]',
    warn: 'bg-amber-950 text-amber-200 forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
    error:
      'bg-red-950 text-red-200 forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
    debug: 'italic text-gray-400 forced-colors:text-[CanvasText]',
  },
} as const satisfies IChatArtifactConsoleTheme;
