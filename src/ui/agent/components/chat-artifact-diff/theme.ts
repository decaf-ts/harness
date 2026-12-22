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
  /** Inline list and row with a `lineTemplate`: both line numbers, no own scroll. */
  readonly inlineNumbered: string;
  readonly lineNumbered: string;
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
  root: 'dcf-agent-artifact-diff min-w-0 overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  header:
    'flex min-w-0 flex-wrap items-center gap-3 border-b border-[var(--dcf-harness-color-border)] px-3 py-2 forced-colors:border-[CanvasText]',
  caption: 'min-w-0 flex-1 text-sm font-semibold',
  stats: 'inline-flex items-center gap-2',
  stat: 'inline-flex items-center gap-1 font-mono text-xs',
  statAdded: 'text-[var(--dcf-harness-color-text-success)] forced-colors:text-[Highlight]',
  statRemoved: 'text-[var(--dcf-harness-color-text-danger)] forced-colors:text-[Mark]',
  modes:
    'inline-flex items-center gap-1 rounded-lg border border-[var(--dcf-harness-color-border)] p-1 forced-colors:border-[CanvasText]',
  mode: 'dcf-touch-target min-h-11 min-w-11 rounded-md px-2 text-xs focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  modeState: {
    active:
      'bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]',
    inactive:
      'bg-transparent text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] forced-colors:text-[CanvasText] forced-colors:hover:bg-[Highlight] forced-colors:hover:text-[HighlightText]',
  },
  empty:
    'm-0 flex items-center gap-2 px-3 py-5 text-sm text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]',
  inline: 'max-h-[32rem] overflow-auto p-2 font-mono text-xs',
  line: 'grid min-h-6 grid-cols-[3rem_1rem_minmax(0,1fr)] gap-2 whitespace-pre-wrap break-words px-2 py-0.5',
  inlineNumbered: 'font-mono text-xs',
  lineNumbered: 'grid min-h-5 grid-cols-[2.5rem_2.5rem_1rem_minmax(0,1fr)] gap-1 whitespace-pre-wrap break-words px-1 leading-5',
  lineState: {
    equal: 'text-[var(--dcf-harness-fg)] forced-colors:text-[CanvasText]',
    added:
      'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-success)] forced-colors:bg-[Canvas] forced-colors:text-[Highlight]',
    removed:
      'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)] forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
    changed:
      'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-warning)] forced-colors:bg-[Canvas] forced-colors:text-[Highlight]',
  },
  number:
    'select-none text-right text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]',
  sign: 'text-center font-semibold',
  text: 'min-w-0 break-words',
  sr: 'sr-only',
  side: 'max-h-[32rem] overflow-auto p-2 font-mono text-xs',
  sideHeader:
    'grid grid-cols-2 gap-2 px-2 py-1 text-xs font-semibold text-[var(--dcf-harness-fg-muted)] forced-colors:text-[CanvasText]',
  sideRow: 'grid grid-cols-2 gap-2',
  sideCell:
    'grid min-h-6 grid-cols-[3rem_minmax(0,1fr)] gap-2 whitespace-pre-wrap break-words px-2 py-0.5',
  sideCellPrevious: 'min-w-0',
  sideCellCurrent: 'min-w-0',
  sideCellEmpty: 'bg-[var(--dcf-harness-bg)] forced-colors:bg-[Canvas]',
} as const satisfies IChatArtifactDiffTheme;
