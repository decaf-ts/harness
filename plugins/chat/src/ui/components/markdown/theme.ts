/**
 * @module harness-chat/ui/components/markdown/theme
 * @description Visual slots of the chat markdown renderer.
 * @summary Holds the class map for the block and inline elements produced by
 * `parseChatMarkdown`. Every slot is a plain Tailwind class string; the default theme uses
 * palette utilities with `dark:` counterparts and a caller overrides it through the
 * component `theme` input.
 */

/**
 * @description Class map describing the visual contract of the markdown renderer.
 * @property {string} root - Root stack classes.
 * @property {string} paragraph - Paragraph classes.
 * @property {string} heading - Shared heading classes.
 * @property {string} heading1 - Level 1 heading size and margins.
 * @property {string} heading2 - Level 2 heading size and margins.
 * @property {string} heading3 - Level 3 and deeper heading size and margins.
 * @property {string} quote - Block quote classes.
 * @property {string} list - List stack classes.
 * @property {string} listOrdered - Ordered list marker classes.
 * @property {string} listUnordered - Unordered list marker classes.
 * @property {string} listItem - List item classes.
 * @property {string} nestedList - Nested list container classes.
 * @property {string} tableWrap - Horizontal scroll wrapper classes of a table.
 * @property {string} table - Table element classes.
 * @property {string} tableRow - Table row classes.
 * @property {string} tableHead - Table header cell classes.
 * @property {string} tableCell - Table body cell classes.
 * @property {string} inlineCode - Inline code classes.
 * @property {string} strong - Strong text classes.
 * @property {string} em - Emphasis classes.
 * @property {string} link - Link classes.
 * @property {string} hr - Horizontal rule classes.
 * @property {string} caret - Inline streaming caret classes shown after the last block when streaming.
 * @property {string} fade - Classes of the text added by the last updates while streaming (opacity only).
 * @interface IChatMarkdownTheme
 * @memberOf module:harness-chat/ui/components/markdown/theme
 */
export interface IChatMarkdownTheme {
  readonly root: string;
  readonly paragraph: string;
  readonly heading: string;
  readonly heading1: string;
  readonly heading2: string;
  readonly heading3: string;
  readonly quote: string;
  readonly list: string;
  readonly listOrdered: string;
  readonly listUnordered: string;
  readonly listItem: string;
  readonly nestedList: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly tableRow: string;
  readonly tableHead: string;
  readonly tableCell: string;
  readonly inlineCode: string;
  readonly strong: string;
  readonly em: string;
  readonly link: string;
  readonly hr: string;
  readonly caret: string;
  readonly fade: string;
}

/**
 * @description Duration of the `fade` slot, in milliseconds: change both together.
 * @const CHAT_MARKDOWN_FADE_MS
 * @type {number}
 * @memberOf module:harness-chat/ui/components/markdown/theme
 */
export const CHAT_MARKDOWN_FADE_MS = 200;

/**
 * @description Default theme of the chat markdown renderer.
 * @const chatMarkdownTheme
 * @type {IChatMarkdownTheme}
 * @memberOf module:harness-chat/ui/components/markdown/theme
 */
export const chatMarkdownTheme = {
  root: 'dcf-chat-markdown flex min-w-0 flex-col text-sm leading-[calc(var(--dcf-font-size)*22.12/14)] text-[var(--dcf-harness-fg)]',
  paragraph: 'my-2 break-words',
  heading: 'font-semibold text-[var(--dcf-harness-fg)]',
  heading1: 'mt-3.5 mb-1.5 text-[length:calc(var(--dcf-font-size)*15/14)] leading-snug',
  heading2: 'mt-3 mb-1 text-sm leading-[calc(var(--dcf-font-size)*22.12/14)]',
  heading3: 'mt-3 mb-1 text-sm leading-[calc(var(--dcf-font-size)*22.12/14)]',
  quote: 'my-2.5 border-l border-[var(--dcf-harness-color-border)] pl-3 text-[var(--dcf-harness-fg-muted)]',
  list: 'my-2 flex min-w-0 flex-col gap-1',
  listOrdered: 'list-decimal pl-4',
  listUnordered: 'list-disc pl-4',
  listItem: 'break-words',
  nestedList: 'mt-1',
  tableWrap: 'my-2 max-w-full overflow-x-auto rounded-md border border-[var(--dcf-harness-color-border)]',
  table: 'w-full border-collapse text-xs leading-[calc(var(--dcf-font-size)*16/14)]',
  tableRow: 'border-b border-[var(--dcf-harness-color-border)] last:border-b-0',
  tableHead:
    'px-2.5 py-1.5 text-left font-medium whitespace-nowrap text-[var(--dcf-harness-fg-muted)]',
  tableCell: 'px-2.5 py-1.5 align-top whitespace-nowrap text-[var(--dcf-harness-fg)]',
  inlineCode:
    'rounded-sm bg-[var(--dcf-harness-bg-2)] px-[5px] py-[2px] font-mono text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg)]',
  strong: 'font-semibold',
  em: 'italic',
  link: 'cursor-pointer text-[var(--dcf-harness-fg)] underline underline-offset-2 hover:text-[var(--dcf-harness-fg)]',
  hr: 'my-2 border-0 border-t border-[var(--dcf-harness-color-border)]',
  caret:
    'ml-0.5 inline-block h-4 w-2 translate-y-0.5 animate-pulse rounded-sm bg-[var(--dcf-harness-color-primary)] align-middle motion-reduce:animate-none',
  fade: 'animate-[dcfh-fade-in_200ms_ease-out] motion-reduce:animate-none',
} as const satisfies IChatMarkdownTheme;
