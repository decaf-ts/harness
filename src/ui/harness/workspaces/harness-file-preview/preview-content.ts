/**
 * @module harness-ui/workspaces/harness-file-preview/preview-content
 * @description What the file preview reads from a text before drawing it.
 * @summary Pure helpers: raw HTML runs of Markdown and the records of a JSON Lines file.
 */

/** A run of Markdown, or a run of raw HTML. */
export type MarkdownSegment =
  | { readonly markdown: string; readonly html?: undefined }
  | { readonly html: string };

const HTML_START = /^ {0,3}<(\/?[a-z][a-z0-9-]*(\s|\/?>|$)|!--)/i;

/**
 * @description Splits raw HTML blocks from Markdown
 * @summary A line opening a tag or a comment, after a blank line or at the start, begins an
 * HTML run that ends at the next blank line. Fenced code is never HTML.
 * ponytail: no Markdown inside an HTML run; nest the reader here if a README needs it.
 * @param {string} source - Markdown source.
 * @returns {MarkdownSegment[]} runs in document order.
 */
export function markdownSegments(source: string): MarkdownSegment[] {
  const segments: MarkdownSegment[] = [];
  let lines: string[] = [];
  let html = false;
  let fence = false;
  let blank = true;
  const flush = (): void => {
    if (lines.length) {
      const text = lines.join("\n");
      segments.push(html ? { html: text } : { markdown: text });
    }
    lines = [];
  };
  for (const line of source.replace(/\r\n?/g, "\n").split("\n")) {
    const empty = !line.trim();
    if (html && empty) {
      flush();
      html = false;
    } else if (!html && !fence && blank && HTML_START.test(line)) {
      flush();
      html = true;
    }
    if (!html && /^\s*```/.test(line)) fence = !fence;
    lines.push(line);
    blank = empty;
  }
  flush();
  return segments;
}

/**
 * @description Leaves out the YAML front matter of a Markdown file
 * @summary It is data about the file, and Markdown would read it as a rule and a heading. Only a block that starts on the first
 * line and has its own closing `---` is left out; after a blank line the first `---` is a rule, so no text is lost.
 * @param {string} source - file text.
 * @returns {string} the text to preview.
 */
export function withoutFrontMatter(source: string): string {
  return source.replace(/^\uFEFF?---[ \t]*\r?\n(?![ \t]*\r?\n)(?:[^]*?\r?\n)??---[ \t]*(?:\r?\n|$)/, "");
}

/** One line of a JSON Lines file. */
export interface JsonlRecord {
  readonly number: number;
  readonly line: string;
  readonly value?: unknown;
  readonly invalid: boolean;
}

/**
 * @description Records of a JSON Lines text, empty lines left out
 * @param {string} text - file text.
 * @returns {JsonlRecord[]} one per line, with its 1-based number.
 */
export function jsonlRecords(text: string): JsonlRecord[] {
  return text.split("\n").flatMap((line, index): JsonlRecord[] => {
    if (!line.trim()) return [];
    try {
      return [{ number: index + 1, line, value: JSON.parse(line) as unknown, invalid: false }];
    } catch {
      return [{ number: index + 1, line, invalid: true }];
    }
  });
}
