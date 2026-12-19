import type { IChatAttachmentInputTheme, IChatComposerTheme } from '@harness/agent';

/**
 * @module harness-ui/workspaces/harness-workspace-chat/theme
 * @description Tailwind class map of the workspace chat: conversation, composer and the composer selector row.
 * @summary The root is a named-width query container (`@container`) the children measure against, so the
 * transcript column and the composer card follow the chat region width instead of the viewport. The root
 * height subtracts the shell header and page paddings (`134px` wide, `198px` under the narrow shell
 * breakpoint) so the transcript scrolls inside the region and the docked composer stays on screen.
 */
export interface IHarnessWorkspaceChatTheme {
  readonly root: string;
  readonly error: string;
  readonly conversation: string;
  readonly messageColumn: string;
  readonly composer: string;
  readonly composerCard: string;
  readonly selectors: string;
  readonly endSelectors: string;
}

export const harnessWorkspaceChatTheme = {
  root: '@container flex h-[calc(100dvh_-_134px)] max-[769px]:h-[calc(100dvh_-_198px)] min-h-0 w-full flex-col gap-3 overflow-hidden',
  error:
    'rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-400',
  conversation: 'min-h-0 flex-1',
  messageColumn:
    'mx-auto flex w-full max-w-[calc(clamp(680px,64cqw,880px)_+_2.5rem)] min-w-0 flex-col gap-2 px-5',
  composer: 'flex w-full shrink-0 flex-col items-center gap-2 px-4 pb-1 pt-2',
  composerCard: 'mx-auto w-full min-w-0 max-w-[768px]',
  selectors: 'flex min-w-0 items-center gap-0.5',
  endSelectors: 'flex min-w-0 items-center justify-end gap-1.5',
} as const satisfies IHarnessWorkspaceChatTheme;

/**
 * Composer theme override passed by the workspace chat (the pixel-parity card look).
 * `background.default` carries the harness card fill: elevated with hairline and shadow in light,
 * the secondary surface without shadow in dark.
 */
export const harnessWorkspaceComposerTheme: Partial<IChatComposerTheme> = {
  root: 'dcf-chat-composer flex w-full flex-col gap-[6px] rounded-[var(--dcf-harness-radius-chat-composer)] p-3 transition-colors',
  input:
    'block min-h-[72px] max-h-36 w-full resize-none border-0! rounded-none! bg-transparent! p-0! text-base! leading-relaxed text-[var(--dcf-harness-fg)] shadow-none! ring-0! outline-none! focus:border-0! focus:shadow-none! focus:ring-0! focus:outline-none! focus-visible:border-0! focus-visible:shadow-none! focus-visible:ring-0! focus-visible:outline-none! disabled:border-0! disabled:shadow-none! disabled:ring-0! disabled:outline-none! disabled:cursor-not-allowed',
  actions: 'flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1',
  start: 'flex min-w-0 items-center gap-0.5',
  end: 'flex min-w-0 items-center justify-end gap-1.5',
  send:
    'dcf-touch-target-hit inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)] outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/20 disabled:cursor-not-allowed disabled:opacity-50',
  stop:
    'dcf-touch-target-hit inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)] outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/20 disabled:cursor-not-allowed disabled:opacity-50',
  background: {
    default:
      'bg-[var(--dcf-harness-color-bg-elevated)] dark:bg-[var(--dcf-harness-color-bg-secondary)] [box-shadow:var(--dcf-harness-shadow-chat-composer)]',
  },
  sendGlyph:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/arrow-up.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
};

/** Attachment-input theme override: the 28 px ghost-circle attach button of the workspace toolbar. */
export const harnessWorkspaceAttachmentInputTheme: Partial<IChatAttachmentInputTheme> = {
  root: 'dcf-chat-attachment-input relative inline-flex items-center',
  trigger:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--dcf-harness-fg-muted)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/20 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  glyph:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/plus.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
};
