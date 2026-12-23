/** @module agent/components/chat-artifact-editor/theme */
import type { AgentChatArtifactKind } from '@decaf-ts/harness-chat/shared';

export interface IChatArtifactEditorTheme {
  readonly root: string;
  readonly header: string;
  readonly kind: string;
  readonly language: string;
  readonly mode: string;
  readonly code: string;
  readonly static: string;
  readonly imageFrame: string;
  readonly image: string;
  readonly empty: string;
  readonly kindIcons: Readonly<Record<AgentChatArtifactKind, string>>;
}

export const chatArtifactEditorTheme = {
  root: 'dcf-agent-artifact-editor flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  header:
    'flex min-h-9 min-w-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-xs text-[var(--dcf-harness-fg-muted)] forced-colors:border-[CanvasText] forced-colors:text-[CanvasText]',
  kind: 'inline-flex shrink-0 items-center gap-1 text-[length:calc(var(--dcf-font-size)*10.88/14)] font-semibold uppercase tracking-wide',
  language:
    'rounded-full border border-[var(--dcf-harness-color-border)] px-2 py-0.5 font-mono text-[length:calc(var(--dcf-font-size)*10.88/14)] forced-colors:border-[CanvasText]',
  mode: 'ml-auto text-[length:calc(var(--dcf-font-size)*10.88/14)] uppercase tracking-wide',
  code: 'block min-w-0',
  static:
    'm-0 min-h-40 min-w-6 max-h-[26rem] overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  imageFrame:
    'm-0 flex min-h-32 justify-center bg-[var(--dcf-harness-bg)] p-3 forced-colors:bg-[Canvas]',
  image: 'm-auto block max-h-[26rem] max-w-full rounded-md object-contain',
  empty: 'mx-auto my-4 min-h-32 max-w-xl',
  kindIcons: { text: 'file', code: 'pencil', image: 'image', sheet: 'box' },
} as const satisfies IChatArtifactEditorTheme;
