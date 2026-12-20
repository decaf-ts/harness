/**
 * @module agent/components/chat-markdown/theme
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
 * @interface IChatMarkdownTheme
 * @memberOf module:agent/components/chat-markdown/theme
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
}

/**
 * @description Default theme of the chat markdown renderer.
 * @const chatMarkdownTheme
 * @type {IChatMarkdownTheme}
 * @memberOf module:agent/components/chat-markdown/theme
 */
export const chatMarkdownTheme = {
  root: 'dcf-chat-markdown flex min-w-0 flex-col text-sm leading-[22.12px] text-gray-900 dark:text-gray-100',
  paragraph: 'my-2 break-words',
  heading: 'font-semibold text-gray-900 dark:text-gray-100',
  heading1: 'mt-3.5 mb-1.5 text-[length:var(--dcf-harness-font-size-subtitle)] leading-snug',
  heading2: 'mt-3 mb-1 text-sm leading-[22.12px]',
  heading3: 'mt-3 mb-1 text-sm leading-[22.12px]',
  quote: 'my-2.5 border-l border-gray-200 pl-3 text-gray-600 dark:border-gray-700 dark:text-gray-400',
  list: 'my-2 flex min-w-0 flex-col gap-1',
  listOrdered: 'list-decimal pl-4',
  listUnordered: 'list-disc pl-4',
  listItem: 'break-words',
  nestedList: 'mt-1',
  tableWrap: 'my-2 max-w-full overflow-x-auto rounded-[8px] border border-gray-200 dark:border-gray-700',
  table: 'w-full border-collapse text-xs leading-4',
  tableRow: 'border-b border-gray-200 last:border-b-0 dark:border-gray-700',
  tableHead:
    'px-2.5 py-1.5 text-left font-medium whitespace-nowrap text-gray-500 dark:text-gray-400',
  tableCell: 'px-2.5 py-1.5 align-top whitespace-nowrap text-gray-900 dark:text-gray-100',
  inlineCode:
    'rounded-[4px] bg-gray-100 px-[5px] py-[2px] font-mono text-xs leading-4 text-primary-700 dark:bg-gray-800 dark:text-primary-300',
  strong: 'font-semibold',
  em: 'italic',
  link: 'cursor-pointer text-primary-700 underline underline-offset-2 hover:text-primary-800 dark:text-primary-300 dark:hover:text-primary-200',
  hr: 'my-2 border-0 border-t border-gray-200 dark:border-gray-700',
  caret:
    'ml-0.5 inline-block h-4 w-2 translate-y-0.5 animate-pulse rounded-sm bg-primary-600 align-middle motion-reduce:animate-none dark:bg-gray-200',
} as const satisfies IChatMarkdownTheme;
