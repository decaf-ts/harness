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
}

export const chatAttachmentPreviewTheme = {
  root: 'dcf-chat-attachment-preview flex flex-col gap-2',
  list: 'm-0 flex flex-wrap gap-2 p-0',
  itemImage:
    'flex min-h-6 max-w-full items-center gap-2 rounded-lg border border-gray-200 bg-gray-100 p-2 dark:border-gray-700 dark:bg-gray-800',
  itemText:
    'flex min-h-6 max-w-full items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-800',
  itemFile:
    'flex min-h-6 max-w-full items-center gap-2 rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-900',
  thumb: 'h-12 w-16 rounded-md object-cover',
  fallbackIcon:
    'flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
  textCard: 'min-w-0 flex-1',
  name: 'block truncate text-xs font-semibold text-gray-900 dark:text-gray-100',
  excerpt: 'm-0 max-w-64 truncate text-xs text-gray-600 dark:text-gray-400',
  meta: 'flex shrink-0 flex-wrap gap-1',
  chip: 'rounded-full bg-gray-200 px-2 py-0.5 text-[10px] text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  removeButton:
    'inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-full text-gray-600 outline-none hover:bg-gray-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-700 dark:text-gray-300 dark:hover:bg-gray-700 dark:focus-visible:outline-cyan-400',
} as const satisfies IChatAttachmentPreviewTheme;
