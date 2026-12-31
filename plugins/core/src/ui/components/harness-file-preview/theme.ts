/**
 * @module harness-core/ui/components/harness-file-preview/theme
 * @description Theme types of the harness workspace file preview.
 * @summary Holds the class slots rendered by
 * {@link HarnessFilePreviewComponent}. The markdown slots reach the reader of the
 * core plugin through {@link harnessFilePreviewMarkdownTheme}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string.
 */
import type { IHarnessMarkdownTheme } from '@decaf-ts/harness-core/ui/markdown';

/**
 * @description Rendering mode selected for a workspace file preview.
 * @summary `"markdown"` renders the lightweight markdown view, `"image"` renders an
 * authenticated blob URL, `"code"` and `"text"` render preformatted content without syntax
 * highlighting.
 * `"lines"` numbers a large text and `"jsonl"` shows one record per line.
 * @typedef {("markdown"|"image"|"text"|"code"|"lines"|"jsonl")} HarnessFilePreviewKind
 * @category Harness UI
 */
export type HarnessFilePreviewKind = 'markdown' | 'image' | 'text' | 'code' | 'lines' | 'jsonl';

/**
 * @description Tailwind class slots rendered by the harness workspace file preview.
 * @summary Every slot is a plain Tailwind class string with its `dark:` counterparts in the
 * same string, so light and dark never drift apart. Heading slots are keyed by markdown
 * heading level; level 6 renders through {@link IHarnessFilePreviewTheme.heading5}.
 * @property {string} root - Host hook class, layout and base text palette.
 * @property {string} surface - Scrollable preview surface that fills the available box.
 * @property {string} image - Authenticated blob image fitted inside the surface.
 * @property {string} loading - Image-loading row that hosts the spinner and its text.
 * @property {string} pre - Preformatted block for code and plain-text previews.
 * @property {string} codeBlock - Fenced markdown code block surface.
 * @property {string} markdown - Markdown document container and body typography.
 * @property {string} heading1 - Level-1 markdown heading.
 * @property {string} heading2 - Level-2 markdown heading.
 * @property {string} heading3 - Level-3 markdown heading.
 * @property {string} heading4 - Level-4 markdown heading.
 * @property {string} heading5 - Level-5 and level-6 markdown heading.
 * @property {string} list - Ordered and unordered list layout, without the marker style. Nested lists reuse the slot, adding one indent step per depth.
 * @property {string} tableWrap - Horizontal-scroll wrapper around a GFM table.
 * @property {string} table - Table element layout inside {@link tableWrap}.
 * @property {string} tableRow - Table row rule.
 * @property {string} tableHead - Table header cell typography.
 * @property {string} tableCell - Table body cell typography.
 * @property {string} quote - Block-quote rule and muted text.
 * @property {string} hr - Horizontal rule.
 * @property {string} inlineCode - Inline code, in the font of the page as the code blocks of the preview.
 * @property {string} link - Safe markdown link.
 * @property {string} empty - Loading text beside the spinner.
 * @property {string} frontmatter - Box of the leading YAML front matter above the page.
 * @property {string} frontmatterFields - Key/value grid of a front matter mapping.
 * @property {string} frontmatterField - Row wrapper of one front matter field.
 * @property {string} frontmatterKey - Field key of a front matter mapping.
 * @property {string} frontmatterValue - Resolved scalar value of a front matter field.
 * @property {string} frontmatterBlock - Authored YAML of a nested value, list or flow collection.
 * @property {string} frontmatterSource - Verbatim front matter source when it is not a mapping.
 * @interface IHarnessFilePreviewTheme
 * @memberOf module:harness-core/ui/components/harness-file-preview/theme
 */
export interface IHarnessFilePreviewTheme {
  readonly root: string;
  readonly surface: string;
  readonly image: string;
  readonly loading: string;
  readonly pre: string;
  readonly codeBlock: string;
  readonly markdown: string;
  readonly heading1: string;
  readonly heading2: string;
  readonly heading3: string;
  readonly heading4: string;
  readonly heading5: string;
  readonly list: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly tableRow: string;
  readonly tableHead: string;
  readonly tableCell: string;
  readonly quote: string;
  readonly hr: string;
  readonly inlineCode: string;
  readonly link: string;
  readonly empty: string;
  readonly frontmatter: string;
  readonly frontmatterFields: string;
  readonly frontmatterField: string;
  readonly frontmatterKey: string;
  readonly frontmatterValue: string;
  readonly frontmatterBlock: string;
  readonly frontmatterSource: string;
  /** Row of the document title (first level-1 heading) with the navigation button. */
  readonly titleRow: string;
  /** Small navigation icon button of the Markdown preview. */
  readonly navButton: string;
  readonly html: string;
  readonly inlineImage: string;
  readonly lines: string;
  readonly line: string;
  readonly lineNumber: string;
  readonly lineText: string;
  readonly invalid: string;
  readonly summary: string;
  readonly tree: string;
}

/**
 * @description Theme of the harness workspace file preview.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces
 * that every slot of {@link IHarnessFilePreviewTheme} is covered.
 * @const harnessFilePreviewTheme
 * @type {IHarnessFilePreviewTheme}
 * @memberOf module:harness-core/ui/components/harness-file-preview/theme
 */
export const harnessFilePreviewTheme = {
  root: 'dcf-harness-file-preview flex min-h-0 flex-1 flex-col text-[var(--dcf-harness-fg)]',
  surface: 'flex min-h-0 flex-1 flex-col overflow-auto',
  image: 'm-auto block max-h-full max-w-full object-contain',
  loading: 'flex items-center gap-2 p-2 text-sm text-[var(--dcf-harness-fg-muted)]',
  pre: 'm-0 overflow-auto whitespace-pre p-2 font-mono text-[length:calc(var(--dcf-font-size)*12.48/14)] leading-normal [tab-size:2]',
  codeBlock:
    'm-0 overflow-x-auto whitespace-pre rounded-lg bg-[var(--dcf-harness-bg-2)] p-3 font-mono text-[length:calc(var(--dcf-font-size)*12.48/14)] leading-normal [tab-size:2]',
  markdown: 'p-2 text-sm leading-relaxed [overflow-wrap:anywhere]',
  heading1: 'mt-4 mb-2 text-[length:calc(var(--dcf-font-size)*21.6/14)] font-semibold leading-tight text-[var(--dcf-harness-fg)]',
  heading2: 'mt-4 mb-2 text-[length:calc(var(--dcf-font-size)*19.2/14)] font-semibold leading-tight text-[var(--dcf-harness-fg)]',
  heading3: 'mt-4 mb-2 text-[length:calc(var(--dcf-font-size)*16.8/14)] font-semibold leading-tight text-[var(--dcf-harness-fg)]',
  heading4: 'mt-4 mb-2 text-base font-semibold leading-tight text-[var(--dcf-harness-fg)]',
  heading5: 'mt-4 mb-2 text-sm font-semibold leading-tight text-[var(--dcf-harness-fg)]',
  list: 'my-2 space-y-1 ps-6',
  tableWrap: 'my-2 max-w-full overflow-x-auto rounded-lg border border-[var(--dcf-harness-color-border)]',
  table: 'w-full border-collapse text-xs leading-normal',
  tableRow: 'border-b border-[var(--dcf-harness-color-border)] last:border-b-0',
  tableHead: 'px-2.5 py-1.5 text-left font-medium whitespace-nowrap text-[var(--dcf-harness-fg-muted)]',
  tableCell: 'px-2.5 py-1.5 align-top whitespace-nowrap text-[var(--dcf-harness-fg)]',
  quote: 'my-3 border-s-2 border-[var(--dcf-harness-color-border)] ps-3 text-[var(--dcf-harness-fg-muted)]',
  hr: 'my-4 border-0 border-t border-[var(--dcf-harness-color-border)]',
  inlineCode: 'rounded bg-[var(--dcf-harness-bg-2)] px-1 py-0.5 font-[inherit]! text-[0.85em] text-[var(--dcf-harness-fg)]',
  link: 'text-[var(--dcf-harness-fg)] underline underline-offset-2 hover:text-[var(--dcf-harness-fg)]',
  empty: 'm-0 text-xs text-[var(--dcf-harness-fg-muted)]',
  frontmatter:
    'mb-3 min-w-0 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-2 text-xs text-[var(--dcf-harness-fg)]',
  frontmatterFields: 'm-0 grid min-w-0 grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1',
  frontmatterField: 'contents',
  frontmatterKey: 'min-w-0 font-mono whitespace-pre-wrap text-[var(--dcf-harness-fg-muted)] [overflow-wrap:anywhere]',
  frontmatterValue: 'm-0 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]',
  frontmatterBlock: 'm-0 min-w-0 whitespace-pre-wrap font-mono [overflow-wrap:anywhere]',
  frontmatterSource: 'm-0 min-w-0 whitespace-pre-wrap font-mono [overflow-wrap:anywhere]',
  titleRow: 'flex min-w-0 items-start gap-1',
  navButton:
    'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  html: '[&_img]:max-w-full [&_a]:underline',
  inlineImage: 'inline-block max-w-full',
  lines: 'min-w-0 p-2 font-mono text-[length:calc(var(--dcf-font-size)*12.48/14)] leading-normal [tab-size:2]',
  line: 'flex min-w-0 gap-3',
  lineNumber: 'w-12 shrink-0 select-none text-right text-[var(--dcf-harness-fg-muted)]',
  lineText: 'min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]',
  invalid: 'min-w-0 flex-1 text-[var(--dcf-harness-color-text-danger)] [overflow-wrap:anywhere]',
  summary: 'cursor-pointer truncate',
  tree: 'm-0 list-none ps-4',
} as const satisfies IHarnessFilePreviewTheme;

/**
 * @description The markdown slots of the file preview, as the markdown reader takes them.
 * @summary Replaces every slot the preview draws in its own way; bold, emphasis and paragraphs keep the look of the page.
 * @const harnessFilePreviewMarkdownTheme
 * @type {Partial<IHarnessMarkdownTheme>}
 * @memberOf module:harness-core/ui/components/harness-file-preview/theme
 */
export const harnessFilePreviewMarkdownTheme = {
  root: '',
  paragraph: '',
  heading: '',
  heading1: harnessFilePreviewTheme.heading1,
  heading2: harnessFilePreviewTheme.heading2,
  heading3: harnessFilePreviewTheme.heading3,
  heading4: harnessFilePreviewTheme.heading4,
  heading5: harnessFilePreviewTheme.heading5,
  quote: harnessFilePreviewTheme.quote,
  list: harnessFilePreviewTheme.list,
  listOrdered: 'list-decimal',
  listUnordered: 'list-disc',
  listItem: '',
  nestedList: '',
  tableWrap: harnessFilePreviewTheme.tableWrap,
  table: harnessFilePreviewTheme.table,
  tableRow: harnessFilePreviewTheme.tableRow,
  tableHead: harnessFilePreviewTheme.tableHead,
  tableCell: harnessFilePreviewTheme.tableCell,
  inlineCode: harnessFilePreviewTheme.inlineCode,
  strong: '',
  em: '',
  link: harnessFilePreviewTheme.link,
  hr: harnessFilePreviewTheme.hr,
} as const satisfies Partial<IHarnessMarkdownTheme>;
