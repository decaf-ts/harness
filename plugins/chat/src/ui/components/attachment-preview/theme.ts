/** Utility classes used by staged attachment previews. */
export interface IChatAttachmentPreviewTheme {
  readonly root: string;
  readonly list: string;
  readonly itemImage: string;
  readonly itemText: string;
  readonly itemFile: string;
  readonly thumb: string;
  readonly fallbackIcon: string;
  readonly textCard: string;
  readonly name: string;
  readonly excerpt: string;
  readonly meta: string;
  readonly chip: string;
  readonly removeButton: string;
  readonly pillList: string;
  readonly pillItem: string;
  readonly pillThumb: string;
  readonly pillFallback: string;
  readonly pillFallbackGlyph: string;
  readonly pillName: string;
  readonly pillRemove: string;
  readonly pillRemoveGlyph: string;
}

export const chatAttachmentPreviewTheme = {
  root: 'dcf-chat-attachment-preview flex flex-col gap-2',
  list: 'm-0 flex flex-wrap gap-2 p-0',
  itemImage:
    'flex min-h-6 max-w-full items-center gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] p-2',
  itemText:
    'flex min-h-6 max-w-full items-center gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-2',
  itemFile:
    'flex min-h-6 max-w-full items-center gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-2',
  thumb: 'h-12 w-16 rounded-md object-cover',
  fallbackIcon:
    'flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg-muted)]',
  textCard: 'min-w-0 flex-1',
  name: 'block truncate text-xs font-semibold text-[var(--dcf-harness-fg)]',
  excerpt: 'm-0 max-w-64 truncate text-xs text-[var(--dcf-harness-fg-muted)]',
  meta: 'flex shrink-0 flex-wrap gap-1',
  chip: 'rounded-lg bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg)]',
  removeButton:
    'inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-full text-[var(--dcf-harness-fg-muted)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  pillList: 'm-0 flex flex-wrap items-center gap-1.5 p-0',
  pillItem:
    'flex h-[26px] max-w-full items-center gap-0 rounded-md bg-[var(--dcf-harness-interactive-hover)] py-px pl-1.5 pr-0 text-[var(--dcf-harness-fg-muted)]',
  pillThumb: 'size-6 rounded-sm object-cover',
  pillFallback:
    'flex size-6 shrink-0 items-center justify-center rounded-sm bg-[var(--dcf-harness-color-bg-secondary)] text-[var(--dcf-harness-fg-muted)]',
  pillFallbackGlyph:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/file.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  pillName:
    'ml-1.5 block max-w-[120px] truncate text-xs text-[var(--dcf-harness-fg-muted)]',
  pillRemove:
    'inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-[var(--dcf-harness-fg-muted)] outline-none hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  pillRemoveGlyph:
    'inline-block size-3 bg-current [mask-image:url(/assets/harness/icons/x.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
} as const satisfies IChatAttachmentPreviewTheme;
