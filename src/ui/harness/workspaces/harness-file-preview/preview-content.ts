/**
 * @module harness-ui/workspaces/harness-file-preview/preview-content
 * @description What the file preview reads from a text before drawing it.
 * @summary Pure helpers: raw HTML runs and images of Markdown, heading anchors and the
 * records of a JSON Lines file.
 */
import { isSafeMarkdownHref } from "@decaf-ts/harness-chat/shared";
import type { ChatMarkdownInline } from "@decaf-ts/harness-chat/shared";

/** A run of Markdown, or a run of raw HTML. */
export type MarkdownSegment =
  | { readonly markdown: string; readonly html?: undefined }
  | { readonly html: string };

const HTML_START = /^ {0,3}<(\/?[a-z][a-z0-9-]*(\s|\/?>|$)|!--)/i;

/**
 * @description Splits raw HTML blocks from Markdown
 * @summary A line opening a tag or a comment, after a blank line or at the start, begins an
 * HTML run that ends at the next blank line. Fenced code is never HTML.
 * ponytail: no Markdown inside an HTML run; nest the parser here if a README needs it.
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

/** An inline token, or the image a `!` in front of a link stands for. */
export type PreviewInline =
  | ChatMarkdownInline
  | { type: "image"; image: true; value: string; href: string };

/**
 * @description Turns a `!` followed by a link into an image
 * @param {ChatMarkdownInline[]} tokens - tokens of one run.
 * @returns {PreviewInline[]} the same run with images.
 */
export function withImages(tokens: readonly ChatMarkdownInline[]): PreviewInline[] {
  const result: PreviewInline[] = [];
  for (const token of tokens) {
    const last = result.at(-1);
    if (
      token?.type === "link" &&
      last?.type === "text" &&
      last.value.endsWith("!") &&
      isSafeMarkdownHref(token.href)
    ) {
      result[result.length - 1] = { type: "text", value: last.value.slice(0, -1) };
      result.push({ type: "image", image: true, value: token.value, href: token.href });
    } else result.push(token);
  }
  return result;
}

/**
 * @description Anchor of a heading title
 * @param {string} title - heading text.
 * @returns {string} lowercase words joined by `-`.
 */
export function headingSlug(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, "-");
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
