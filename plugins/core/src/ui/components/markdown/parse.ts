/**
 * @module harness-core/ui/components/markdown/parse
 * @description Reads Markdown (CommonMark and GFM) into the tree the reader draws.
 * @summary The grammar is `mdast-util-from-markdown` with the GFM extensions. What comes out is still an mdast
 * tree, already safe to draw: a link has an accepted address or is only its label, references hold their address,
 * raw HTML is text and the nesting is limited. No `@angular/*` import.
 */
import type { Definition, Image, Nodes, Root, RootContent, TableRow } from 'mdast';
import { fromMarkdown, type Options } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';

/** A node of the tree; {@link parseMarkdown} says which mdast nodes never reach it. */
export type MarkdownNode = Nodes;

/** An image; `linked` when it is inside a link, where another link cannot be drawn. */
export interface MarkdownImage extends Image {
  linked: boolean;
}

/** Levels of nodes drawn; a list takes two for each level. What is deeper is drawn as its text. */
export const MARKDOWN_MAX_DEPTH = 40;
/** Quote and list markers read at the start of one line. */
const MAX_LINE_MARKERS = 64;
/** Runs of `*`, `_` and `~`, or of one bracket, read as formatting in one paragraph: pairing them grows with their square. */
const MAX_PAIRED_RUNS = 1000;
/** Images read in one paragraph: images inside images grow with their cube. */
const MAX_IMAGES = 200;
/** Longest run of one marker read as formatting. */
const MAX_RUN_LENGTH = 64;

type SyntaxExtension = Exclude<NonNullable<Options['extensions']>[number], unknown[]>;

type Construct = Exclude<NonNullable<SyntaxExtension['text']>[number], unknown[] | undefined>;

/** Leaves as text the rest of the line from the first run of a marker over a limit, or from one that is too long. */
function markerLimit(maxRuns: number): Construct {
  const seen = new WeakMap<object, number>();
  return {
    name: 'markerLimit',
    tokenize(effects, ok, nok) {
      // One tokenizer reads the text of one paragraph, heading or cell.
      const runs = (seen.get(this) ?? 0) + 1;
      seen.set(this, runs);
      let marker: number | null = null;
      let length = 0;
      const inside: typeof ok = (code) => {
        if (code !== null && code === marker) {
          length += 1;
          effects.consume(code);
          return inside;
        }
        if (runs > maxRuns || length > MAX_RUN_LENGTH) return rest(code);
        effects.exit('data');
        return nok(code);
      };
      const rest: typeof ok = (code) => {
        // The end of the text, or of a line: the codes under -2.
        if (code === null || code < -2) {
          effects.exit('data');
          return ok(code);
        }
        effects.consume(code);
        return rest;
      };
      return (code) => {
        marker = code;
        effects.enter('data');
        return inside(code);
      };
    },
  };
}

const delimiters = markerLimit(MAX_PAIRED_RUNS);

const OPTIONS: Options = {
  extensions: [
    // `10~20` is a range, not a strikethrough.
    gfm({ singleTilde: false }),
    // Not drawn, so they stay the text that was written: checkboxes and footnotes. Without blocks of raw HTML,
    // the Markdown around the tags is still read.
    { disable: { null: ['htmlFlow', 'tasklistCheck', 'gfmFootnoteCall', 'gfmPotentialFootnoteCall', 'gfmFootnoteDefinition'] } },
    // By character code: `*`, `_`, `~`, `[`, `]` and the `!` of an image.
    { text: { 42: delimiters, 95: delimiters, 126: delimiters, 91: markerLimit(MAX_PAIRED_RUNS), 93: markerLimit(MAX_PAIRED_RUNS), 33: markerLimit(MAX_IMAGES) } },
  ],
  mdastExtensions: [gfmFromMarkdown()],
};

const LINE_MARKERS = new RegExp(`^(?:[ \\t]*(?:>|(?:[-+*]|\\d{1,9}[.)])(?=[ \\t]))){${MAX_LINE_MARKERS}}[ \\t]*(?=[-+*>\\d])`, 'gm');
const THEMATIC_BREAK = /^[ \t]*([-*_])(?:[ \t]*\1)+[ \t]*$/;

/**
 * Limits the quotes and lists one line may open: reading them grows with their square.
 *
 * @param source - Markdown source.
 * @returns The source, with the first marker over the limit of a line escaped, so the rest of the line is text.
 */
export function limitLineMarkers(source: string): string {
  return source.replace(LINE_MARKERS, (markers, at: number) => {
    const end = source.indexOf('\n', at);
    return THEMATIC_BREAK.test(source.slice(at, end < 0 ? undefined : end)) ? markers : `${markers}\\`;
  });
}

/**
 * Reads a source into the raw mdast tree, with positions.
 *
 * @param source - Markdown source, already through {@link limitLineMarkers}.
 * @returns The root.
 */
export function readMarkdown(source: string): Root {
  return fromMarkdown(source, OPTIONS);
}

const SAFE_SCHEME = /^(https?:\/\/[^/\\]|mailto:|#|\/(?![/\\])|\.{1,2}\/)/i;

/**
 * Checks whether a link target is safe to render as a link.
 *
 * @param href - Link target, with its entities and escapes already decoded.
 * @returns `true` for `http(s)://`, `mailto:`, absolute paths, fragments and relative paths;
 * `false` for any other scheme (including `javascript:` and `data:`), control characters
 * inside a scheme, backslashes (URL parsers treat them as slashes) and protocol-relative
 * URLs.
 */
export function isSafeMarkdownHref(href: string): boolean {
  const value = href.trim();
  if (!value) return false;
  if (value.includes('\\')) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return false;
  }
  if (/^\/\//.test(value)) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return SAFE_SCHEME.test(value) && !/^\/\//.test(value);
  return true;
}

/**
 * Text of a node and of all it holds.
 *
 * @param node - Any node.
 * @returns The text without formatting; an image gives its description.
 */
export function markdownText(node: MarkdownNode): string {
  let text = '';
  // A stack, not recursion: the depth of the source is not limited here.
  const pending: MarkdownNode[] = [node];
  for (let next = pending.pop(); next; next = pending.pop()) {
    if ('children' in next) pending.push(...[...next.children].reverse());
    else if ('value' in next) text += next.value;
    else if ('alt' in next) text += next.alt ?? '';
    else if (next.type === 'break') text += ' ';
  }
  return text;
}

/**
 * Anchor of a heading title.
 *
 * @param title - Heading text.
 * @returns Lowercase words joined by `-`.
 */
export function headingSlug(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-');
}

interface ReadContext {
  readonly definitions: ReadonlyMap<string, Definition>;
  readonly literalLinksUntil: number;
  readonly depth: number;
  readonly linked: boolean;
}

const textNode = (value: string): MarkdownNode => ({ type: 'text', value });
/** A line end inside a paragraph is a space. */
const oneLine = (value: string): string => value.replace(/\r\n?|\n/g, ' ');

function drawable(node: MarkdownNode, context: ReadContext): MarkdownNode[] {
  // A list and a table are drawn whole, down to their items and cells, or not at all.
  const levels = node.type === 'table' ? 2 : node.type === 'list' ? 1 : 0;
  if (context.depth + levels > MARKDOWN_MAX_DEPTH && 'children' in node) {
    const text = textNode(oneLine(markdownText(node)));
    return [['list', 'blockquote', 'table'].includes(node.type) ? { type: 'paragraph', children: [text as never] } : text];
  }
  const inside = (children: readonly MarkdownNode[], linked = context.linked): never[] =>
    children.flatMap((child) => drawable(child, { ...context, depth: context.depth + 1, linked })) as never[];
  const link = (url: string, title: string | null | undefined, children: readonly MarkdownNode[]): MarkdownNode[] => {
    const safe = isSafeMarkdownHref(url);
    const label = inside(children, safe || context.linked);
    return safe ? [{ type: 'link', url: url.trim(), title, children: label }] : label;
  };
  const image = (url: string, title: string | null | undefined, alt: string | null | undefined): MarkdownNode[] => {
    if (!isSafeMarkdownHref(url)) return alt ? [textNode(alt)] : [];
    const drawn: MarkdownImage = { type: 'image', url: url.trim(), title, alt, linked: context.linked };
    return [drawn];
  };
  switch (node.type) {
    case 'text':
    case 'html':
      return [textNode(oneLine(node.value))];
    case 'code':
      return [{ ...node, value: node.value.replace(/\r\n?/g, '\n') }];
    case 'link':
      return (node.position?.end.offset ?? 0) > context.literalLinksUntil && isLiteralLink(node) ? inside(node.children) : link(node.url, node.title, node.children);
    case 'linkReference':
    case 'imageReference': {
      const { url = '', title } = context.definitions.get(node.identifier) ?? {};
      if (node.identifier.startsWith('^')) return [textNode(`[${node.label}]`)];
      return node.type === 'linkReference' ? link(url, title, node.children) : image(url, title, node.alt);
    }
    case 'image':
      return image(node.url, node.title, node.alt);
    case 'definition':
      return node.identifier.startsWith('^')
        ? [{ type: 'paragraph', children: [textNode(`[${node.label}]: ${node.url}${node.title ? ` "${node.title}"` : ''}`) as never] }]
        : [];
    case 'list':
      return [{ ...node, spread: !!node.spread || node.children.some(({ spread }) => spread), children: inside(node.children) }];
    case 'table': {
      const rows = inside(node.children) as TableRow[];
      const columns = rows[0]?.children.length ?? 0;
      for (const { children } of rows) while (children.length < columns) children.push({ type: 'tableCell', children: [] });
      return [{ ...node, children: rows }];
    }
    default:
      return 'children' in node ? [{ ...node, children: inside(node.children) } as MarkdownNode] : [node];
  }
}

/** Whether a link is an address written alone, not `[label](address)`: its text is the address. */
export function isLiteralLink(node: MarkdownNode): boolean {
  if (node.type !== 'link' || node.children.length !== 1) return false;
  const [label] = node.children;
  return label.type === 'text' && label.position?.start.offset === node.position?.start.offset;
}

/**
 * Turns raw blocks into the ones to draw.
 *
 * @param root - Tree the blocks belong to; its definitions give the references their address.
 * @param blocks - Blocks of the root, all of them by default.
 * @param literalLinksUntil - Offset where a growing source may still change: an address written alone that ends after it is text.
 * @returns The blocks in document order.
 */
export function drawableBlocks(root: Root, blocks: readonly RootContent[] = root.children, literalLinksUntil = Infinity): MarkdownNode[] {
  const definitions = new Map<string, Definition>();
  const pending: MarkdownNode[] = [root];
  for (let next = pending.pop(); next; next = pending.pop()) {
    // The first definition of a name wins, so children are read in order.
    if (next.type === 'definition' && !definitions.has(next.identifier)) definitions.set(next.identifier, next);
    else if (next.type === 'root' || next.type === 'blockquote' || next.type === 'list' || next.type === 'listItem') pending.push(...[...next.children].reverse());
  }
  return blocks.flatMap((block) => drawable(block, { definitions, literalLinksUntil, depth: 1, linked: false }));
}

/**
 * Reads a finished source.
 *
 * @param source - Markdown source.
 * @returns Blocks in document order. No `html`, reference or definition node is left, a `link` always has an
 * accepted address, and nothing is deeper than {@link MARKDOWN_MAX_DEPTH}.
 */
export function parseMarkdown(source: string): MarkdownNode[] {
  return drawableBlocks(readMarkdown(limitLineMarkers(source ?? '')));
}
