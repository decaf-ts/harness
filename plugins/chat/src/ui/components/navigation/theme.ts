/**
 * @module harness-chat/ui/components/navigation/theme
 * @description Tailwind class slots of the chat navigation rail and preview card.
 * @summary The rail is a fixed-pitch vertical column of short horizontal marks mounted in the
 * trailing gutter of the chat container; hovering or focusing a mark reveals a preview card to
 * its left. Every slot is a Tailwind palette utility with its `dark:` counterpart or a
 * `--dcf-harness-*` token.
 */

/**
 * @description Class map of the chat navigation rail.
 * @interface IChatNavigationTheme
 * @memberOf module:harness-chat/ui/components/navigation/theme
 */
export interface IChatNavigationTheme {
  readonly rail: string;
  readonly markWrap: string;
  readonly markButton: string;
  readonly markBase: string;
  readonly markInactive: string;
  readonly markActive: string;
  readonly preview: string;
  readonly previewTitle: string;
  readonly previewText: string;
}

/**
 * @description Concrete theme of the chat navigation rail.
 * @const chatNavigationTheme
 * @type {IChatNavigationTheme}
 * @memberOf module:harness-chat/ui/components/navigation/theme
 */
export const chatNavigationTheme = {
  rail: 'pointer-events-auto flex flex-col items-end opacity-50 transition-opacity duration-150 ease-out hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none',
  markWrap: 'relative flex h-2.5 items-center justify-end',
  markButton:
    'flex h-2.5 w-5 min-h-0 shrink-0 cursor-pointer items-center justify-end rounded-none border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-primary)] forced-colors:focus-visible:outline-[Highlight]',
  markBase:
    'block h-0.5 w-5 origin-right rounded-full transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none',
  markInactive: 'scale-x-[0.6] bg-[var(--dcf-harness-fg-muted)]',
  markActive: 'scale-x-100 bg-[var(--dcf-harness-fg)]',
  preview:
    'pointer-events-none absolute right-[calc(100%+8px)] top-1/2 z-30 max-h-[100px] w-[300px] -translate-y-1/2 overflow-hidden rounded-[14px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-[10px] shadow-[var(--dcf-harness-shadow-chat-composer)]',
  previewTitle:
    'truncate whitespace-nowrap text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] font-medium text-[var(--dcf-harness-fg)]',
  previewText: 'mt-1 line-clamp-3 text-[length:calc(var(--dcf-font-size)*12/14)] leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IChatNavigationTheme;
