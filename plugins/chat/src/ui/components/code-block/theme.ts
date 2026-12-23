/**
 * @module harness-chat/ui/components/code-block/theme
 * @description Visual slots of the chat code block component.
 * @summary Holds the interface and the class map that belong only to the code block: the block
 * surfaces, the header and copy controls, the code region and the syntax token colours. Every
 * class is a documented Tailwind palette utility; the token map is keyed by
 * {@link AgentChatCodeTokenType} so a new token category fails here until it is styled.
 */
import type { AgentChatCodeTokenType } from './code-block.component';

/**
 * @description Class map describing the visual contract of the chat code block.
 * @summary Every slot is a plain Tailwind class string; only the root carries the stable
 * `dcf-chat-code-block` hook. Palette-dependent
 * surfaces carry their `dark:` counterparts in the same string, so light and dark never drift
 * apart. Syntax token colours use the `--dcf-harness-code-*` tokens on the
 * `--dcf-harness-alias-code-bg` surface, so both follow the palette.
 * @property {string} root - Root figure classes (surface, border and text colour).
 * @property {string} header - Header row classes shown when `showHeader` is true.
 * @property {string} title - Header title classes (single-line ellipsis).
 * @property {string} copy - Copy button classes applied through the button `className` input.
 * @property {string} actions - Header actions wrapper classes (wrap and copy controls).
 * @property {string} wrap - Wrap toggle button classes applied through the button `className` input.
 * @property {string} wrapActive - Extra wrap toggle classes while wrapping is on.
 * @property {string} preWrap - Extra pre classes while wrapping is on.
 * @property {string} pre - Scrollable code region classes (keyboard focusable).
 * @property {string} code - Code element classes (monospace, preserved whitespace).
 * @property {string} token - Base token span classes shared by every token type.
 * @property {Readonly<Record<AgentChatCodeTokenType, string>>} tokens - Palette class of each
 * syntax token type; a new member of {@link AgentChatCodeTokenType} must be added here.
 * @interface IChatCodeBlockTheme
 * @memberOf module:harness-chat/ui/components/code-block/theme
 */
export interface IChatCodeBlockTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly copy: string;
  readonly actions: string;
  readonly wrap: string;
  readonly wrapActive: string;
  readonly preWrap: string;
  readonly pre: string;
  readonly code: string;
  readonly token: string;
  readonly tokens: Readonly<Record<AgentChatCodeTokenType, string>>;
}

/**
 * @description Concrete theme of the chat code block component.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every {@link AgentChatCodeTokenType} is covered by `tokens`.
 * @const chatCodeBlockTheme
 * @type {IChatCodeBlockTheme}
 * @memberOf module:harness-chat/ui/components/code-block/theme
 */
export const chatCodeBlockTheme = {
  root: 'dcf-chat-code-block m-0 min-w-0 overflow-hidden rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-alias-code-bg)] text-[var(--dcf-harness-alias-code-text)]',
  header:
    'flex min-h-10 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-alias-code-bg)] px-3 py-1 text-[var(--dcf-harness-fg-muted)]',
  title:
    'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  copy: 'ml-auto inline-flex min-h-11 min-w-[24px] items-center justify-center gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-1 text-xs text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] motion-reduce:transition-none forced-colors:border-[ButtonText]',
  actions: 'ml-auto flex items-center gap-0.5',
  wrap: '',
  wrapActive: '',
  preWrap: 'whitespace-pre-wrap break-words',
  pre: 'm-0 max-h-96 overflow-auto p-3 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  code: 'whitespace-pre font-mono text-xs leading-[calc(var(--dcf-font-size)*24/14)] [tab-size:2]',
  token: '',
  tokens: {
    plain: 'text-[var(--dcf-harness-alias-code-text)]',
    comment: 'italic text-[var(--dcf-harness-code-comment)]',
    string: 'text-[var(--dcf-harness-code-string)]',
    number: 'text-[var(--dcf-harness-code-number)]',
    keyword: 'font-semibold text-[var(--dcf-harness-code-keyword)]',
    literal: 'text-[var(--dcf-harness-code-title)]',
    punctuation: 'text-[var(--dcf-harness-fg-muted)]',
  },
} as const satisfies IChatCodeBlockTheme;
