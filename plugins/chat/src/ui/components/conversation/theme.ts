/**
 * @module harness-chat/ui/components/conversation/theme
 * @description Visual slots of the chat conversation component.
 * @summary Holds the interface and the class map that belong only to the conversation: the root
 * grid, the scrollable transcript, the empty state, the scroll-to-bottom affordance and the
 * download toolbar. Every slot is a documented Tailwind palette utility with its `dark:`
 * counterpart in the same string.
 */

/**
 * @description Class map describing the visual contract of the chat conversation.
 * @summary Every slot is a plain Tailwind class string; only the root carries the stable
 * `dcf-chat-conversation` hook. A class that
 * changes between palettes carries its `dark:` counterpart in the same string, so light and dark
 * never drift apart. The `dark:` variant is class-based (`dcf-palette-dark`).
 * @property {string} root - Root grid classes (transcript row plus toolbar row).
 * @property {string} transcript - Scrollable transcript classes (focusable log region).
 * @property {string} empty - Empty-state wrapper classes.
 * @property {string} emptyMessage - Empty-state message text classes.
 * @property {string} scroll - Scroll-to-bottom button classes applied through the button
 * `className` input.
 * @property {string} scrollHost - Classes applied to the scroll button host element (layout/placement).
 * @property {string} toolbar - Download toolbar footer classes.
 * @property {string} download - Download button classes applied through the button `className`
 * input.
 * @interface IChatConversationTheme
 * @memberOf module:harness-chat/ui/components/conversation/theme
 */
export interface IChatConversationTheme {
  readonly root: string;
  readonly transcript: string;
  readonly empty: string;
  readonly emptyMessage: string;
  readonly scroll: string;
  readonly scrollHost: string;
  readonly toolbar: string;
  readonly download: string;
}

/**
 * @description Concrete theme of the chat conversation component.
 * @summary Exhaustive class map consumed by the template; kept in sync with the
 * {@link IChatConversationTheme} contract through `as const satisfies`.
 * @const chatConversationTheme
 * @type {IChatConversationTheme}
 * @memberOf module:harness-chat/ui/components/conversation/theme
 */
export const chatConversationTheme = {
  root: 'dcf-chat-conversation relative grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  transcript:
    'flex min-h-32 min-w-0 flex-col gap-2 overflow-y-auto p-3 scroll-smooth motion-reduce:scroll-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  empty: 'flex flex-1 items-center justify-center p-6 text-center',
  emptyMessage: 'm-0 max-w-xl text-sm text-[var(--dcf-harness-fg-muted)]',
  scroll:
    'dcf-touch-target absolute bottom-12 right-4 z-10 flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] text-[var(--dcf-harness-fg)] shadow-theme-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  scrollHost: '',
  toolbar:
    'flex justify-end border-t border-dashed border-[var(--dcf-harness-color-border)] px-3 py-2',
  download:
    'dcf-touch-target flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 text-sm font-medium text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
} as const satisfies IChatConversationTheme;
