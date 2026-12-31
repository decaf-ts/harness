/**
 * @module harness-core/ui/markdown
 * @description Public API for the `@decaf-ts/harness-core/ui/markdown` entry: the Markdown reader.
 * @summary An entry of its own, which imports no `@harness/*`: `src/ui` uses the reader, and `@decaf-ts/harness-core/ui`
 * imports `src/ui`.
 */
export { DcfHarnessMarkdownComponent } from './markdown.component';
export { headingSlug, isSafeMarkdownHref, markdownText, parseMarkdown, shareDefinitions } from './parse';
export type { MarkdownLinkHandler } from './markdown.component';
export type { MarkdownImage, MarkdownNode } from './parse';
export type { IHarnessMarkdownTheme } from './theme';
