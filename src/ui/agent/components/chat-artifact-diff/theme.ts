/** @module agent/components/chat-artifact-diff/theme */
import type { AgentChatDiffRow } from '../../types';

export type ChatArtifactDiffRowKind = AgentChatDiffRow['kind'];
export interface IChatArtifactDiffTheme {
  readonly root: string;
  readonly header: string;
  readonly caption: string;
  readonly stats: string;
  readonly stat: string;
  readonly statAdded: string;
  readonly statRemoved: string;
  readonly modes: string;
  readonly mode: string;
  readonly modeState: Readonly<Record<'active' | 'inactive', string>>;
  readonly empty: string;
  readonly inline: string;
  readonly line: string;
  readonly lineState: Readonly<Record<ChatArtifactDiffRowKind, string>>;
  readonly number: string;
  readonly sign: string;
  readonly text: string;
  readonly sr: string;
  readonly side: string;
  readonly sideHeader: string;
  readonly sideRow: string;
  readonly sideCell: string;
  readonly sideCellPrevious: string;
  readonly sideCellCurrent: string;
  readonly sideCellEmpty: string;
}

export const chatArtifactDiffTheme = {
  root: 'dcf-agent-artifact-diff min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  header:
    'flex min-w-0 flex-wrap items-center gap-3 border-b border-gray-200 px-3 py-2 dark:border-gray-700 forced-colors:border-[CanvasText]',
  caption: 'min-w-0 flex-1 text-sm font-semibold',
  stats: 'inline-flex items-center gap-2',
  stat: 'inline-flex items-center gap-1 font-mono text-xs',
  statAdded: 'text-green-700 dark:text-green-300 forced-colors:text-[Highlight]',
  statRemoved: 'text-red-700 dark:text-red-300 forced-colors:text-[Mark]',
  modes:
    'inline-flex items-center gap-1 rounded-lg border border-gray-300 p-1 dark:border-gray-600 forced-colors:border-[CanvasText]',
  mode: 'dcf-touch-target min-h-11 min-w-11 rounded-md px-2 text-xs focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 dark:focus-visible:outline-primary-300 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  modeState: {
    active:
      'bg-primary-600 text-white dark:bg-primary-400 dark:text-gray-950 forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]',
    inactive:
      'bg-transparent text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800 forced-colors:text-[CanvasText] forced-colors:hover:bg-[Highlight] forced-colors:hover:text-[HighlightText]',
  },
  empty:
    'm-0 flex items-center gap-2 px-3 py-5 text-sm text-gray-600 dark:text-gray-300 forced-colors:text-[CanvasText]',
  inline: 'max-h-[32rem] overflow-auto p-2 font-mono text-xs',
  line: 'grid min-h-6 grid-cols-[3rem_1rem_minmax(0,1fr)] gap-2 whitespace-pre-wrap break-words px-2 py-0.5',
  lineState: {
    equal: 'text-gray-700 dark:text-gray-200 forced-colors:text-[CanvasText]',
    added:
      'bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100 forced-colors:bg-[Canvas] forced-colors:text-[Highlight]',
    removed:
      'bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100 forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
    changed:
      'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100 forced-colors:bg-[Canvas] forced-colors:text-[Highlight]',
  },
  number:
    'select-none text-right text-gray-600 dark:text-gray-400 forced-colors:text-[CanvasText]',
  sign: 'text-center font-semibold',
  text: 'min-w-0 break-words',
  sr: 'sr-only',
  side: 'max-h-[32rem] overflow-auto p-2 font-mono text-xs',
  sideHeader:
    'grid grid-cols-2 gap-2 px-2 py-1 text-xs font-semibold text-gray-600 dark:text-gray-300 forced-colors:text-[CanvasText]',
  sideRow: 'grid grid-cols-2 gap-2',
  sideCell:
    'grid min-h-6 min-w-0 grid-cols-[3rem_minmax(0,1fr)] gap-2 whitespace-pre-wrap break-words px-2 py-0.5',
  sideCellPrevious: 'min-w-0',
  sideCellCurrent: 'min-w-0',
  sideCellEmpty: 'bg-gray-50 dark:bg-gray-950 forced-colors:bg-[Canvas]',
} as const satisfies IChatArtifactDiffTheme;
