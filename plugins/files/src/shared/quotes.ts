/**
 * @module harness-files/shared/quotes
 * @description Composer reference chips of the files panel: their records and texts.
 * @summary A chip is a quoted selection, a file or a folder. Its record is kept
 * on the server per session (never in browser storage) and `text` is what goes
 * to the model when the message is sent. Pure: no Node
 * and no Angular type.
 */

/** Longest selection that travels as a fenced block; a longer one sends its heading only. */
export const QUOTE_SELECTION_LIMIT = 500;

/** Most chips one session keeps. */
export const QUOTE_STORE_CAP = 200;

/** Longest `text` of one record: the block, its heading and fences. */
export const QUOTE_TEXT_MAX_LENGTH = 8192;

/** Largest stored list of one session, serialized. */
export const QUOTE_STORE_MAX_BYTES = 524288;

/** 1-based, inclusive source lines of a selection. */
export interface QuoteLines {
  readonly start: number;
  readonly end: number;
}

/** What a chip stands for. */
export type FileQuoteKind = "quote" | "file" | "folder";

/** One chip of a session's composer. */
export interface FileQuote {
  /** 1 to 64 of `A-Za-z0-9._-`, unique in the session. */
  readonly id: string;
  readonly kind: FileQuoteKind;
  /** Workspace-relative path with `/` separators, without a trailing `/`. */
  readonly path: string;
  /** Quoted lines, when the selection maps to them. */
  readonly lines?: QuoteLines;
  /** What is sent: the fenced block, the heading, or `@path` / `@path/`. */
  readonly text: string;
}

/**
 * @description Heading of a quote: `path`, `path:12` or `path:12-15`
 * @param {string} path - workspace-relative path.
 * @param {QuoteLines} [lines] - quoted lines.
 * @returns {string} the heading.
 */
export function quoteHeader(path: string, lines?: QuoteLines): string {
  if (!lines) return path;
  const end = lines.end > lines.start ? `-${lines.end}` : "";
  return `${path}:${lines.start}${end}`;
}

/**
 * @description Identity shown on a chip: `a.md`, `a.md L12` or `a.md L12-15`
 * @param {string} path - workspace-relative path.
 * @param {QuoteLines} [lines] - quoted lines.
 * @returns {string} the file name and its lines.
 */
export function quoteWhere(path: string, lines?: QuoteLines): string {
  const file = path.slice(path.lastIndexOf("/") + 1);
  if (!lines) return file;
  const end = lines.end > lines.start ? `-${lines.end}` : "";
  return `${file} L${lines.start}${end}`;
}

/**
 * @description Text a quote sends
 * @param {string} path - workspace-relative path.
 * @param {QuoteLines | undefined} lines - quoted lines.
 * @param {string} selected - selected text.
 * @returns {string} a fenced block headed by {@link quoteHeader} up to
 * {@link QUOTE_SELECTION_LIMIT} characters, else the heading alone.
 */
export function quoteText(
  path: string,
  lines: QuoteLines | undefined,
  selected: string
): string {
  const header = quoteHeader(path, lines);
  if (selected.length > QUOTE_SELECTION_LIMIT) return header;
  return `\`\`\`${header}\n${selected}\n\`\`\``;
}

/**
 * @description Find the source lines of text selected in a rendered preview
 * @param {string} source - file text.
 * @param {string} selected - selected plain text; one trailing newline is ignored.
 * @returns {QuoteLines | undefined} the lines, only for exactly one occurrence.
 */
export function linesOfSelection(source: string, selected: string): QuoteLines | undefined {
  const text = selected.endsWith("\n") ? selected.slice(0, -1) : selected;
  if (text === "") return undefined;
  const at = source.indexOf(text);
  if (at === -1 || source.indexOf(text, at + 1) !== -1) return undefined;
  const lineAt = (index: number): number => source.slice(0, index).split("\n").length;
  return { start: lineAt(at), end: lineAt(at + text.length - 1) };
}
