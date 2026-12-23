/**
 * @description Attachment formats rendered by the chat attachment part.
 * @memberOf module:agent/components/chat-attachment-part/theme
 */
export type AttachmentPartKind = 'image' | 'text' | 'file';

/**
 * @description Utility classes rendered by the chat attachment part.
 * @summary Defines the root surface, attachment kind variants and content slots.
 * @property {string} root - Figure layout, neutral border and readable foreground.
 * @property {Record<AttachmentPartKind, string>} kind - Mutually exclusive image, text and file surfaces.
 * @property {string} image - Responsive image sizing and contained media surface.
 * @property {string} text - Layout for the text preview and caption.
 * @property {string} caption - Muted attachment caption layout.
 * @property {string} content - Scrollable, wrapped text preview.
 * @property {string} fallback - Named fallback chip for non-renderable image and file content.
 * @property {string} name - Truncated attachment name.
 * @property {string} chip - MIME label treatment.
 * @property {string} emptyState - Block display class for the shared empty-state component.
 * @interface IChatAttachmentPartTheme
 * @memberOf module:agent/components/chat-attachment-part/theme
 */
export interface IChatAttachmentPartTheme {
  readonly root: string;
  readonly kind: Record<AttachmentPartKind, string>;
  readonly image: string;
  readonly text: string;
  readonly caption: string;
  readonly content: string;
  readonly fallback: string;
  readonly name: string;
  readonly chip: string;
  readonly emptyState: string;
}

/**
 * @description Tailwind theme contract for each attachment rendering state.
 * @const chatAttachmentPartTheme
 * @type {IChatAttachmentPartTheme}
 * @memberOf module:agent/components/chat-attachment-part/theme
 */
export const chatAttachmentPartTheme = {
  root: 'dcf-chat-attachment-part inline-flex max-w-[22rem] flex-col gap-1 rounded-lg border border-[var(--dcf-harness-color-border)] p-1 text-[var(--dcf-harness-fg)]',
  kind: {
    image: 'bg-[var(--dcf-harness-bg-2)]',
    text: 'bg-[var(--dcf-harness-bg)]',
    file: 'bg-[var(--dcf-harness-bg)]',
  },
  image:
    'block max-h-64 max-w-full rounded-md bg-[var(--dcf-harness-bg-2)] object-contain',
  text: 'flex min-w-0 flex-col gap-1',
  caption: 'flex min-w-0 items-center gap-1 text-xs text-[var(--dcf-harness-fg-muted)]',
  content:
    'm-0 max-h-48 overflow-auto rounded-md bg-[var(--dcf-harness-bg)] p-2 font-mono text-xs leading-relaxed text-[var(--dcf-harness-fg)] whitespace-pre-wrap break-words',
  fallback:
    'inline-flex min-w-0 items-center gap-2 rounded-md bg-[var(--dcf-harness-bg-2)] px-2 py-1 text-sm text-[var(--dcf-harness-fg)]',
  name: 'max-w-48 overflow-hidden text-ellipsis whitespace-nowrap',
  chip: 'shrink-0 rounded-full bg-[var(--dcf-harness-bg-2)] px-1.5 py-0.5 text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg)]',
  emptyState: 'block',
} as const satisfies IChatAttachmentPartTheme;
