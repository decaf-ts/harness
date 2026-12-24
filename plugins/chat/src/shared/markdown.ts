/**
 * @module harness-chat/shared/markdown
 * @description Pure parser for the conversation body's markdown subset.
 * @summary Turns assistant text into a typed block and inline-token model that Angular
 * templates render without direct DOM HTML. It covers CommonMark paragraphs, ATX headings,
 * fenced code, block quotes, ordered/unordered lists with nesting, horizontal rules and
 * GFM tables; inline code, strong, emphasis and safe links. Raw HTML is never interpreted
 * and link targets outside `http:`, `https:`, `mailto:` and relative paths fall back to
 * plain label text.
 */

/** One inline token of a markdown text run. */
export type ChatMarkdownInline =
  | { type: "text"; value: string }
  | { type: "code"; value: string }
  | { type: "strong"; value: string }
  | { type: "em"; value: string }
  | { type: "link"; value: string; href: string };

/** One item of a list block, with its nested child lists. */
export interface ChatMarkdownListItem {
  /** Inline content of the item. */
  inline: ChatMarkdownInline[];
  /** Nested lists belonging to this item. */
  children: ChatMarkdownList[];
}

/** Ordered or unordered list content, optionally nested inside another list item. */
export interface ChatMarkdownList {
  /** Whether the list uses ordered numbering. */
  ordered: boolean;
  /** First number of an ordered list; `1` for unordered lists. */
  start: number;
  /** Items in document order. */
  items: ChatMarkdownListItem[];
}

/** Paragraph block. */
export interface ChatMarkdownParagraphBlock {
  type: "paragraph";
  inline: ChatMarkdownInline[];
}

/** ATX heading block with its level and inline content. */
export interface ChatMarkdownHeadingBlock {
  type: "heading";
  level: 1 | 2 | 3 | 4 | 5 | 6;
  inline: ChatMarkdownInline[];
}

/** Fenced code block; an unterminated fence closes at the end of the text. */
export interface ChatMarkdownCodeBlock {
  type: "code";
  code: string;
  language?: string;
}

/** Block quote block. */
export interface ChatMarkdownQuoteBlock {
  type: "quote";
  inline: ChatMarkdownInline[];
}

/** List block. */
export interface ChatMarkdownListBlock extends ChatMarkdownList {
  type: "list";
}

/** GFM table block with inline tokens in every cell. */
export interface ChatMarkdownTableBlock {
  type: "table";
  header: ChatMarkdownInline[][];
  rows: ChatMarkdownInline[][][];
}

/** Horizontal rule block. */
export interface ChatMarkdownHrBlock {
  type: "hr";
}

/** A block produced by {@link parseChatMarkdown}. */
export type ChatMarkdownBlock =
  | ChatMarkdownParagraphBlock
  | ChatMarkdownHeadingBlock
  | ChatMarkdownCodeBlock
  | ChatMarkdownQuoteBlock
  | ChatMarkdownListBlock
  | ChatMarkdownTableBlock
  | ChatMarkdownHrBlock;

const SAFE_SCHEME = /^(https?:\/\/[^/\\]|mailto:|#|\/(?![/\\])|\.{1,2}\/)/i;

/**
 * Checks whether a link target is safe to render as a link.
 *
 * @param href - Raw link target.
 * @returns `true` for `http(s)://`, `mailto:`, absolute paths, fragments and relative paths;
 * `false` for any other scheme (including `javascript:` and `data:`), control characters
 * inside a scheme, backslashes (URL parsers treat them as slashes) and protocol-relative
 * URLs.
 */
export function isSafeMarkdownHref(href: string): boolean {
  const value = href.trim();
  if (!value) return false;
  if (value.includes("\\")) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return false;
  }
  if (/^\/\//.test(value)) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return SAFE_SCHEME.test(value) && !/^\/\//.test(value);
  return true;
}

/**
 * Tokenizes one line of inline markdown.
 *
 * @param text - Inline source text.
 * @returns Inline tokens in document order; unsafe links become their label text.
 */
export function tokenizeChatMarkdownInline(text: string): ChatMarkdownInline[] {
  const tokens: ChatMarkdownInline[] = [];
  let buffer = "";
  const flush = (): void => {
    if (buffer.length > 0) {
      tokens.push({ type: "text", value: buffer });
      buffer = "";
    }
  };
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "`") {
      const end = text.indexOf("`", index + 1);
      if (end > index) {
        flush();
        tokens.push({ type: "code", value: text.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }
    if (char === "[") {
      const close = text.indexOf("]", index + 1);
      const open = close >= 0 ? text.indexOf("(", close + 1) : -1;
      const end = open >= 0 ? text.indexOf(")", open + 1) : -1;
      if (close > index && open === close + 1 && end > open) {
        const label = text.slice(index + 1, close);
        const href = text.slice(open + 1, end).trim();
        flush();
        if (isSafeMarkdownHref(href)) {
          tokens.push({ type: "link", value: label, href });
        } else {
          tokens.push({ type: "text", value: label });
        }
        index = end + 1;
        continue;
      }
    }
    if (char === "*" && text[index + 1] === "*") {
      const end = text.indexOf("**", index + 2);
      if (end > index + 1) {
        flush();
        tokens.push({ type: "strong", value: text.slice(index + 2, end) });
        index = end + 2;
        continue;
      }
    }
    if (char === "*" || char === "_") {
      const end = text.indexOf(char, index + 1);
      if (end > index + 1) {
        flush();
        tokens.push({ type: "em", value: text.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }
    buffer += char;
    index += 1;
  }
  flush();
  return tokens;
}

/** What a marker follows when it is ordinary text: a word, a path, a glob or another marker. */
const NOT_BEFORE_OPENER = /[\p{Script=Latin}\d_*/\\.=@#$~+]/u;
/** What an opening marker is never followed by. */
const NOT_AFTER_OPENER = /[\s.,;:!?)\]}/]/;

function opensEmphasis(text: string, index: number, size: number): boolean {
  if (index > 0 && NOT_BEFORE_OPENER.test(text[index - 1])) return false;
  return index + size === text.length || !NOT_AFTER_OPENER.test(text[index + size]);
}

/**
 * Whether code, strong text or a link closes after the start of a run. An opener before it is then
 * ordinary text (`[0, 1) then **bold**`); a token right after the opener belongs to it.
 */
function holdsClosedToken(run: string): boolean {
  return tokenizeChatMarkdownInline(run)
    .slice(1)
    .some(({ type }) => type !== "text" && type !== "em");
}

/**
 * Completes the inline syntax that is still open at the end of a text being streamed, so that
 * {@link tokenizeChatMarkdownInline} formats it at once instead of showing its markers.
 *
 * @param text - Inline source text that is still growing.
 * @returns The text with its open strong, emphasis or code closed, a marker with nothing after it
 * removed, and an open link reduced to its label. A partial link target is never kept. Lone markers
 * that are ordinary text (`2 * 3`, `snake_case`) stay as they are.
 */
export function completeChatMarkdownInline(text: string): string {
  let index = 0;
  let loneBracket = false;
  while (index < text.length) {
    const char = text[index];
    if (char === "`") {
      const end = text.indexOf("`", index + 1);
      if (end >= 0) {
        index = end + 1;
        continue;
      }
      if (index + 1 === text.length) return text.slice(0, index);
      if (text[index + 1] !== " ") return `${text}\``;
    }
    if (char === "[") {
      const close = text.indexOf("]", index + 1);
      const label = close < 0 ? text.slice(index + 1) : text.slice(index + 1, close);
      const end = close >= 0 && text[close + 1] === "(" ? text.indexOf(")", close + 2) : -1;
      if (end >= 0) {
        index = end + 1;
        continue;
      }
      if (close < 0 || close + 1 === text.length || text[close + 1] === "(") {
        if (close < 0 ? holdsClosedToken(label) : label.includes("[")) loneBracket = true;
        // The tokenizer would pair the added `]` with the lone bracket before it.
        else if (loneBracket) return text.slice(0, index) + completeChatMarkdownInline(label);
        // A link with no target is not safe, so the tokenizer turns it into its label.
        else return `${text.slice(0, index)}[${label}]()`;
      }
    }
    if (char === "*" && text[index + 1] === "*") {
      const end = text.indexOf("**", index + 2);
      if (end >= 0) {
        index = end + 2;
        continue;
      }
      if (opensEmphasis(text, index, 2)) {
        if (index + 2 === text.length) return text.slice(0, index);
        return text + (text.endsWith("*") ? "*" : "**");
      }
    }
    if (char === "*" || char === "_") {
      const end = text.indexOf(char, index + 1);
      if (end > index + 1) {
        index = end + 1;
        continue;
      }
      if (end < 0 && opensEmphasis(text, index, 1) && !holdsClosedToken(text.slice(index + 1))) {
        return index + 1 === text.length ? text.slice(0, index) : text + char;
      }
    }
    index += 1;
  }
  return text;
}

/** Tokenizes a run of a growing source: one that may still grow has its open syntax completed. */
function tokenizeRun(text: string, open: boolean): ChatMarkdownInline[] {
  return tokenizeChatMarkdownInline(open ? completeChatMarkdownInline(text) : text);
}

interface ListLine {
  indent: number;
  ordered: boolean;
  ordinal: number;
  content: string;
}

const LIST_LINE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;

function parseListLine(line: string): ListLine | null {
  const match = LIST_LINE.exec(line);
  if (!match) return null;
  const marker = match[2];
  const ordered = /^\d+\.$/.test(marker);
  return {
    indent: match[1].replace(/\t/g, "    ").length,
    ordered,
    ordinal: ordered ? Number.parseInt(marker, 10) : 1,
    content: match[3].trim(),
  };
}

function splitTableRow(line: string): string[] {
  let value = line.trim();
  if (value.startsWith("|")) value = value.slice(1);
  if (value.endsWith("|")) value = value.slice(0, -1);
  return value.split("|").map((cell) => cell.trim());
}

function isTableDelimiter(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function parseList(lines: string[], start: number, streaming: boolean): { block: ChatMarkdownListBlock; next: number } {
  const first = parseListLine(lines[start]);
  const root: ChatMarkdownListBlock = {
    type: "list",
    ordered: first?.ordered ?? false,
    start: first?.ordered ? first.ordinal : 1,
    items: [],
  };
  const stack: Array<{ indent: number; list: ChatMarkdownList }> = [
    { indent: first?.indent ?? 0, list: root },
  ];
  let index = start;
  while (index < lines.length) {
    const line = parseListLine(lines[index]);
    if (!line) break;
    while (stack.length > 1 && line.indent < stack[stack.length - 1].indent) stack.pop();
    let top = stack[stack.length - 1];
    if (line.indent > top.indent) {
      const parent = top.list.items[top.list.items.length - 1];
      const child: ChatMarkdownList = {
        ordered: line.ordered,
        start: line.ordered ? line.ordinal : 1,
        items: [],
      };
      if (parent) {
        parent.children.push(child);
        stack.push({ indent: line.indent, list: child });
        top = stack[stack.length - 1];
      }
    }
    top.list.items.push({
      inline: tokenizeRun(line.content, streaming && index === lines.length - 1),
      children: [],
    });
    index += 1;
  }
  return { block: root, next: index };
}

/**
 * Parses markdown source into the conversation body's block model.
 *
 * @param source - Markdown source text; may end inside an open code fence while streaming.
 * @param streaming - Whether the source is still growing: the inline syntax open at its end is then
 * completed by {@link completeChatMarkdownInline}.
 * @returns Blocks in document order. Raw HTML is left as text and unsafe links become plain labels.
 */
export function parseChatMarkdown(source: string, streaming = false): ChatMarkdownBlock[] {
  const lines = (source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: ChatMarkdownBlock[] = [];
  let index = 0;
  const paragraph: string[] = [];
  const last = lines.length - 1;

  const flushParagraph = (open = false): void => {
    if (paragraph.length === 0) return;
    blocks.push({
      type: "paragraph",
      inline: tokenizeRun(paragraph.join(" ").trim(), open),
    });
    paragraph.length = 0;
  };

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    const fence = /^```(.*)$/.exec(trimmed);
    if (fence) {
      flushParagraph();
      const language = fence[1].trim() || undefined;
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !/^```/.test(lines[index].trim())) {
        body.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({
        type: "code",
        code: body.join("\n"),
        ...(language ? { language } : {}),
      });
      continue;
    }

    if (trimmed === "") {
      flushParagraph(streaming && index === last);
      index += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ type: "hr" });
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      const level = Math.min(6, heading[1].length) as 1 | 2 | 3 | 4 | 5 | 6;
      blocks.push({
        type: "heading",
        level,
        inline: tokenizeRun(heading[2].trim(), streaming && index === last),
      });
      index += 1;
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      flushParagraph();
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quote.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push({
        type: "quote",
        inline: tokenizeRun(
          quote.join(" ").trim(),
          streaming && (index > last || (index === last && lines[index].trim() === ""))
        ),
      });
      continue;
    }

    if (
      trimmed.includes("|") &&
      index + 1 < lines.length &&
      isTableDelimiter(lines[index + 1])
    ) {
      flushParagraph();
      const header = splitTableRow(trimmed).map((cell) =>
        tokenizeChatMarkdownInline(cell)
      );
      const rows: ChatMarkdownInline[][][] = [];
      index += 2;
      while (index < lines.length && lines[index].trim() !== "" && lines[index].includes("|")) {
        const open = streaming && index === last && !lines[index].trim().endsWith("|");
        const cells = splitTableRow(lines[index]).map((cell, position, row) =>
          tokenizeRun(cell, open && position === row.length - 1)
        );
        while (cells.length < header.length) cells.push([]);
        rows.push(cells.slice(0, header.length));
        index += 1;
      }
      blocks.push({ type: "table", header, rows });
      continue;
    }

    if (parseListLine(line)) {
      flushParagraph();
      const parsed = parseList(lines, index, streaming);
      blocks.push(parsed.block);
      index = parsed.next;
      continue;
    }

    paragraph.push(trimmed);
    index += 1;
  }

  flushParagraph(streaming);
  return blocks;
}
