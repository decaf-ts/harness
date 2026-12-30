/**
 * @module harness-core/ui/components/harness-file-preview/preview-content
 * @description What the file preview reads from a text before drawing it.
 * @summary Pure helpers: raw HTML runs of Markdown, its leading YAML front matter and the records of a JSON Lines file.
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

/** A leading YAML front matter block: its source and the Markdown body after its closing delimiter. */
export interface FrontMatterBlock {
  readonly source: string;
  readonly body: string;
}

/**
 * One top-level entry of a front matter mapping. `block` marks a value shown as authored YAML
 * (a nested mapping, list or flow collection) instead of a resolved scalar.
 */
export interface FrontMatterField {
  readonly key: string;
  readonly value: string;
  readonly block: boolean;
}

// Only an opening `---` on the first line (after an optional BOM) counts; the block ends at the
// first closing `---` or `...` line. A blank first line is text, not front matter.
const FRONT_MATTER = /^\uFEFF?---[ \t]*\r?\n(?![ \t]*\r?\n)(?:([\s\S]*?)\r?\n)??(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/u;

/**
 * @description Splits a leading YAML front matter block from Markdown text
 * @summary The block starts at a `---` on the first line and ends at the first `---` or `...` line.
 * An unterminated block is not front matter and stays in the body.
 * @param {string} source - Markdown source.
 * @returns {FrontMatterBlock | undefined} block source and the body after it, or `undefined` when there is none.
 */
export function splitFrontMatter(source: string): FrontMatterBlock | undefined {
  const match = FRONT_MATTER.exec(source);
  if (match === null) return undefined;
  return { source: match[1] ?? "", body: source.slice(match[0].length) };
}

const isBlank = (line: string): boolean => !line.trim();
const isComment = (line: string): boolean => /^\s*#/.test(line);

/** Removes a `#` comment that starts a word of a plain line, keeping quoted text intact. */
function withoutComment(line: string): string {
  let quote = "";
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quote === '"' && char === "\\") index += 1;
    else if (quote === "'" && char === "'" && line[index + 1] === "'") index += 1;
    else if (quote && char === quote) quote = "";
    else if (!quote && (char === '"' || char === "'") && (index === 0 || /[\s:[{,]/.test(line[index - 1]))) quote = char;
    else if (!quote && char === "#" && (index === 0 || /\s/.test(line[index - 1]))) return line.slice(0, index).trimEnd();
  }
  return line.trimEnd();
}

/** Resolves a quoted YAML scalar, or `undefined` when its quotes or escapes cannot be read. */
function unquote(text: string): string | undefined {
  const quote = text[0];
  if (quote !== '"' && quote !== "'") return text;
  if (text.length < 2 || text[text.length - 1] !== quote) return undefined;
  const inner = text.slice(1, -1);
  if (quote === "'") return inner.replace(/''/g, "'").replace(/\r?\n/g, " ");
  const escapes: Record<string, string> = {
    n: "\n",
    t: "\t",
    r: "\r",
    "0": "\0",
    '"': '"',
    "\\": "\\",
    "/": "/",
    " ": " ",
    b: "\b",
    f: "\f",
  };
  let value = "";
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index];
    if (char === "\n") {
      value += " ";
      continue;
    }
    if (char !== "\\") {
      value += char;
      continue;
    }
    const next = inner[++index];
    if (next === undefined) return undefined;
    if (next === "\n") {
      // An escaped line break joins the lines without a space.
      while (inner[index + 1] === " " || inner[index + 1] === "\t") index += 1;
      continue;
    }
    if (next in escapes) value += escapes[next];
    else if (next === "x" || next === "u" || next === "U") {
      const size = next === "x" ? 2 : next === "u" ? 4 : 8;
      const code = inner.slice(index + 1, index + 1 + size);
      if (!new RegExp(`^[0-9a-fA-F]{${size}}$`).test(code)) return undefined;
      value += String.fromCodePoint(Number.parseInt(code, 16));
      index += size;
    } else return undefined;
  }
  return value;
}

/** A top-level `key: rest` line, or `undefined` when the line is not a mapping key. */
function mappingKey(line: string): { key: string; rest: string } | undefined {
  if (/^\s/.test(line) || /^-(?:[ \t]|$)/.test(line) || /^[?[\]{}|>!&*%@`]/.test(line)) return undefined;
  if (line.startsWith('"') || line.startsWith("'")) {
    const quote = line[0];
    let end = 1;
    for (; end < line.length; end += 1) {
      if (quote === '"' && line[end] === "\\") end += 1;
      else if (line[end] === quote) {
        if (quote === "'" && line[end + 1] === "'") end += 1;
        else break;
      }
    }
    if (end >= line.length) return undefined;
    const after = /^[ \t]*:[ \t]?([\s\S]*)$/.exec(line.slice(end + 1));
    if (!after) return undefined;
    const key = unquote(line.slice(0, end + 1));
    return key === undefined ? undefined : { key, rest: after[1] };
  }
  const colon = /:(?=[ \t]|$)/.exec(line);
  if (!colon) return undefined;
  const key = line.slice(0, colon.index).trim();
  if (!key || /\s#|^#/.test(key)) return undefined;
  return { key, rest: line.slice(colon.index + 1).trimStart() };
}

/** Dedents the authored lines of a block value and trims its end. */
function blockText(lines: readonly string[]): string {
  const content = [...lines];
  while (content.length && isBlank(content[0])) content.shift();
  while (content.length && isBlank(content[content.length - 1])) content.pop();
  const indent = Math.min(...content.filter((line) => !isBlank(line)).map((line) => /^[ \t]*/.exec(line)![0].length));
  return content.map((line) => line.slice(Math.min(indent, line.length))).join("\n");
}

/** Resolves a `|` or `>` block scalar body; `folded` joins the lines of a paragraph with spaces. */
function blockScalar(lines: readonly string[], folded: boolean, indicatorIndent: number): string {
  const nonBlank = lines.filter((line) => !isBlank(line));
  const indent = indicatorIndent || (nonBlank.length ? Math.min(...nonBlank.map((line) => /^[ \t]*/.exec(line)![0].length)) : 0);
  const content = lines.map((line) => (isBlank(line) ? "" : line.slice(Math.min(indent, line.length))));
  while (content.length && content[content.length - 1] === "") content.pop();
  if (!folded) return content.join("\n").trimEnd();
  const paragraphs: string[] = [];
  let current: string[] = [];
  for (const line of content) {
    if (line === "") {
      if (current.length) paragraphs.push(current.join(" "));
      current = [];
      paragraphs.push("");
    } else current.push(line);
  }
  if (current.length) paragraphs.push(current.join(" "));
  while (paragraphs.at(-1) === "") paragraphs.pop();
  return paragraphs.join("\n");
}

/** Folds the lines of a plain multi-line scalar: single breaks become spaces, blank lines newlines. */
function plainScalar(lines: readonly string[]): string {
  const content = lines.filter((line) => !isComment(line)).map((line) => withoutComment(line.trim()));
  const paragraphs: string[] = [];
  let current: string[] = [];
  for (const line of content) {
    if (!line) {
      if (current.length) paragraphs.push(current.join(" "));
      current = [];
      paragraphs.push("");
    } else current.push(line);
  }
  if (current.length) paragraphs.push(current.join(" "));
  while (paragraphs.at(-1) === "") paragraphs.pop();
  return paragraphs.join("\n").trim();
}

/** The field of one top-level mapping entry, or `undefined` when its value cannot be read safely. */
function fieldValue(key: string, rest: string, continuation: readonly string[]): FrontMatterField | undefined {
  let head = rest.trim();
  if (head.startsWith("#")) head = "";
  if (!head) {
    const meaningful = continuation.filter((line) => !isBlank(line) && !isComment(line));
    if (!meaningful.length) return { key, value: "", block: false };
    const first = meaningful[0].trimStart();
    if (/^(?:-|[?]|\[|\{)/.test(first) || /^[^#:]+:(?:\s|$)/.test(first)) {
      return { key, value: blockText(continuation), block: true };
    }
    return { key, value: plainScalar(continuation), block: false };
  }
  const indicator = /^([|>])(?:[+-]?[1-9]?|[1-9][+-]?)(?:[ \t]+#.*)?$/.exec(head);
  if (indicator) {
    const digit = /[1-9]/.exec(head.slice(1));
    return { key, value: blockScalar(continuation, indicator[1] === ">", Number(digit?.[0] ?? 0)), block: false };
  }
  if (head.startsWith("[") || head.startsWith("{")) {
    return { key, value: blockText([head, ...continuation]), block: true };
  }
  if (head.startsWith('"') || head.startsWith("'")) {
    const quote = head[0];
    const joined = [head, ...continuation].join("\n");
    let end = 1;
    for (; end < joined.length; end += 1) {
      if (quote === '"' && joined[end] === "\\") end += 1;
      else if (joined[end] === quote) {
        if (quote === "'" && joined[end + 1] === "'") end += 1;
        else break;
      }
    }
    if (end >= joined.length) return undefined;
    const [firstTail, ...otherTails] = joined.slice(end + 1).split("\n");
    if (withoutComment(firstTail).trim() || otherTails.some((line) => !isBlank(line) && !isComment(line))) return undefined;
    const value = unquote(joined.slice(0, end + 1));
    return value === undefined ? undefined : { key, value, block: false };
  }
  const scalar = withoutComment(head);
  const more = continuation.filter((line) => !isComment(line));
  const value = more.some((line) => !isBlank(line)) ? plainScalar([scalar, ...more]) : scalar.trim();
  return { key, value: value.trim(), block: false };
}

/**
 * @description Reads the top-level fields of a YAML front matter block
 * @summary A mapping gives its top-level keys and values. String scalars show their resolved value
 * (block scalars folded or kept by their indicator); nested mappings, lists and flow collections keep
 * their authored YAML so nothing is lost. No YAML parser is added to the client: a document that is
 * not a top-level mapping, or whose quotes or escapes cannot be read, answers `undefined` and the
 * caller shows the source as written.
 * @param {string} source - YAML between the front matter delimiters.
 * @returns {FrontMatterField[] | undefined} fields (`[]` for an empty block), or `undefined` when not a mapping.
 */
export function frontMatterFields(source: string): FrontMatterField[] | undefined {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const fields: FrontMatterField[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (isBlank(line) || isComment(line)) {
      index += 1;
      continue;
    }
    const entry = mappingKey(line);
    if (!entry) return undefined;
    index += 1;
    const continuation: string[] = [];
    while (index < lines.length && (isBlank(lines[index]) || /^\s/.test(lines[index]))) {
      continuation.push(lines[index]);
      index += 1;
    }
    const field = fieldValue(entry.key, entry.rest, continuation);
    if (!field) return undefined;
    fields.push(field);
  }
  return fields;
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
