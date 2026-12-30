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
/** Empty cells added to the short rows of one table: `| a` under a wide header would draw a cell for each column. */
const MAX_EMPTY_CELLS = 2000;

/** Where an address written alone ends though no space follows it: the full-width punctuation of Chinese and Japanese. */
export const ADDRESS_STOP = /[\u3001\u3002\u3008-\u3011\u3014-\u301b\uff01\uff08\uff09\uff0c\uff0e\uff1a\uff1b\uff1f\uff5b\uff5d]/;

type Token = Parameters<NonNullable<Construct['resolveAll']>>[0][number][1];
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

const CJK = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\p{scx=Bopomofo}]/u;
const PUNCTUATION = /[\p{P}\p{S}]/u;
/** Punctuation that ends a phrase. An opening one or a quote is not here: `(**a**` and `"**a**"` start a bold after it. */
const PHRASE_END = /[\p{Pe}\p{Pf}.,:;!?%…]/u;

/**
 * Reads `**` beside punctuation with no space around it as people write it, where CommonMark leaves the markers:
 * `请**「注意」**后面`, `**重要：**内容`, `**Note:**text`. The rest is the construct of CommonMark.
 */
const strongBesidePunctuation: Construct = {
  name: 'strongBesidePunctuation',
  tokenize(effects, ok, nok) {
    const attention = [this.parser.constructs.text?.[42] ?? []].flat().find(({ name }) => name === 'attention');
    const character = (code: number | null): string => (code !== null && code > 0 ? String.fromCharCode(code) : '');
    const before = character(this.previous);
    const adjust: typeof ok = (code) => {
      const run = this.events[this.events.length - 1][1];
      const after = character(code);
      if (run.end.offset - run.start.offset > 1) {
        if (CJK.test(before) && PUNCTUATION.test(after)) run._open = true;
        if ((PUNCTUATION.test(before) && CJK.test(after)) || (PHRASE_END.test(before) && /[\p{L}\p{N}]/u.test(after))) run._close = true;
      }
      return ok(code);
    };
    return attention ? effects.attempt(attention, adjust, nok) : nok;
  },
};

/** Longest address read. */
const MAX_ADDRESS = 8000;

/** Whether an address here would be in the label of a link that is still open; what was walked is marked, as GFM does. */
function isInLabel(events: readonly (readonly [unknown, Token & { _gfmAutolinkLiteralWalkedInto?: boolean }, unknown])[]): boolean {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const [, token] = events[index];
    if ((token.type === 'labelLink' || token.type === 'labelImage') && !token._balanced) return true;
    if (token._gfmAutolinkLiteralWalkedInto) break;
  }
  if (events.length) events[events.length - 1][1]._gfmAutolinkLiteralWalkedInto = true;
  return false;
}

/** Length of an address without the punctuation of the phrase at its end; a `)` stays when its `(` is in the address. */
function addressLength(address: string): number {
  let end = address.length;
  let unpaired = address.split(')').length - address.split('(').length;
  for (; /[?!.,:;*_~'"\])]/.test(address[end - 1]); end -= 1) {
    if (address[end - 1] !== ')') continue;
    if (unpaired <= 0) break;
    unpaired -= 1;
  }
  return end;
}

/**
 * An address written alone that ends at an {@link ADDRESS_STOP}; with none before the next space, it is the one of GFM. One that is
 * too long, or with a long run of punctuation, is text: GFM looks for the end of the address again at each mark of the run.
 */
const addressBeforeStop: Construct = {
  name: 'addressBeforeStop',
  tokenize(effects, ok, nok) {
    const before = this.previous === null || this.previous < 0 ? ' ' : String.fromCharCode(this.previous);
    let address = '';
    let run = 0;
    const isOver = (): boolean => run > MAX_RUN_LENGTH || address.length > MAX_ADDRESS;
    const ahead: Construct = {
      partial: true,
      tokenize: (_, found, missing) => {
        const look: typeof ok = (code) => {
          const character = code === null || code < 0 ? ' ' : String.fromCharCode(code);
          const isStop = ADDRESS_STOP.test(character);
          // At nine characters, `https://` and one more, any other word stops here.
          if (isStop || character === ' ' || isOver() || (address.length === 9 && !/^(?:https?:\/\/|www\.)/i.test(address))) {
            effects.exit('data');
            return (isStop || isOver()) && /^(?:https?:\/\/|www\.)[\p{L}\p{N}]/iu.test(address) ? found(code) : missing(code);
          }
          address += character;
          run = /[!"&'()*,.:;<?\]_~]/.test(character) ? run + 1 : 0;
          effects.consume(code);
          return look;
        };
        return (code) => {
          effects.enter('data');
          return look(code);
        };
      },
    };
    const write: typeof ok = (code) => {
      const isWeb = /^w/i.test(address);
      if (!(isWeb ? /[\s(*_[\]~]/ : /[^a-z]/i).test(before) || isInLabel(this.events)) return nok(code);
      // The tokens of GFM, which it does not declare as types.
      const [link, value] = ['literalAutolink', isWeb ? 'literalAutolinkWww' : 'literalAutolinkHttp'] as unknown as ['autolink', 'autolinkProtocol'];
      let left = isOver() ? address.length : addressLength(address);
      const inside: typeof ok = (next) => {
        if (left > 0) {
          left -= 1;
          effects.consume(next);
          return inside;
        }
        if (isOver()) effects.exit('data');
        else {
          effects.exit(value);
          effects.exit(link);
        }
        return ok(next);
      };
      if (isOver()) effects.enter('data');
      else {
        effects.enter(link);
        effects.enter(value);
      }
      return inside(code);
    };
    return effects.check(ahead, write, nok);
  },
};

const GFM_TREE = gfmFromMarkdown();
/**
 * Links the addresses the tokenizer leaves as text, those after an unpaired `[`. It is not part of the reading: what it writes
 * has no position, and it would link an address that is still growing.
 */
const LINK_LEFT_ADDRESSES = GFM_TREE.flatMap(({ transforms }) => transforms ?? []);

const OPTIONS: Options = {
  extensions: [
    // `10~20` is a range, not a strikethrough.
    gfm({ singleTilde: false }),
    // The last extension is tried first. By character code: `H`, `W`, `h` and `w`.
    { text: { 72: addressBeforeStop, 87: addressBeforeStop, 104: addressBeforeStop, 119: addressBeforeStop } },
    // Not drawn, so they stay the text that was written: checkboxes and footnotes. Without blocks of raw HTML,
    // the Markdown around the tags is still read.
    { disable: { null: ['htmlFlow', 'tasklistCheck', 'gfmFootnoteCall', 'gfmPotentialFootnoteCall', 'gfmFootnoteDefinition'] } },
    { text: { 42: strongBesidePunctuation } },
    // By character code: `*`, `_`, `~`, `[`, `]` and the `!` of an image.
    { text: { 42: delimiters, 95: delimiters, 126: delimiters, 91: markerLimit(MAX_PAIRED_RUNS), 93: markerLimit(MAX_PAIRED_RUNS), 33: markerLimit(MAX_IMAGES) } },
  ],
  mdastExtensions: GFM_TREE.map((extension) => ({ ...extension, transforms: [] })),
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

/** The paragraph, heading or cell at the end of a growing source (every cell, while it may not be a table), and what the next text may still change in it. */
export interface GrowingLeaf {
  /** The source that was read; the offsets are of it. */
  readonly source: string;
  /** Where it starts; nothing after it is settled. */
  readonly start: number;
  /** An address that ends after it is not drawn: a code span, a tag or an image may still take it in. */
  readonly linksUntil: number;
  /** The same, for an address written alone: it may still grow, or be inside the label of a link. */
  readonly bareUntil: number;
  /** An image that starts from here on is inside the label of an open link. */
  readonly linkedFrom: number;
}

interface ReadContext {
  readonly definitions: ReadonlyMap<string, Definition>;
  /** Set only inside the leaf that is growing. */
  readonly growing: GrowingLeaf | null;
  /** The source is growing: a later definition may turn any `[label]` into a link. */
  readonly streaming: boolean;
  /** Inside a leaf with such a label: an image is drawn without its link. */
  readonly labelled: boolean;
  /** Empty cells the table already has in the rows that are not in this source. */
  readonly emptyCells: number;
  readonly depth: number;
  readonly linked: boolean;
}

const textNode = (value: string): MarkdownNode => ({ type: 'text', value });
/** A line end inside a paragraph is a space. */
const oneLine = (value: string): string => value.replace(/\r\n?|\n/g, ' ');

/** Whether the next text may still change or take away the address of a node of the growing leaf. */
function isUnproven(node: MarkdownNode, { source, linksUntil, bareUntil, linkedFrom }: GrowingLeaf): boolean {
  const from = node.position?.start.offset;
  const to = node.position?.end.offset;
  // With no position nothing is proven.
  if (from === undefined || to === undefined || to > linksUntil) return true;
  if (isLiteralLink(node) && to > bareUntil) return true;
  // `[label]` alone may still be followed by its address.
  if ((node.type === 'linkReference' || node.type === 'imageReference') && node.referenceType === 'shortcut' && (to >= linkedFrom || /^(?:\s*$|[([])/.test(source.slice(to, to + 2)))) return true;
  // The line may still become the header of a table, which cuts it at each `|`.
  return /(?<!\\)\|/.test(source.slice(from, to));
}

/** Links the addresses left as text in a leaf that no longer changes. */
function linkLeftAddresses(leaf: Extract<MarkdownNode, { type: 'paragraph' | 'heading' | 'tableCell' }>): void {
  const split = (node: MarkdownNode): void => {
    if (!('children' in node) || node.type === 'link' || node.type === 'linkReference') return;
    node.children.forEach(split);
    node.children = node.children.flatMap((child) =>
      child.type === 'text' && ADDRESS_STOP.test(child.value) ? child.value.split(new RegExp(`(?=${ADDRESS_STOP.source})`)).map(textNode) : [child]
    ) as never[];
  };
  split(leaf);
  for (const transform of LINK_LEFT_ADDRESSES) transform(leaf as never);
}

function drawable(node: MarkdownNode, context: ReadContext): MarkdownNode[] {
  if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'tableCell') {
    const text = markdownText(node);
    const start = node.position?.start.offset;
    let growing = context.growing && context.growing.start <= (start ?? 0) ? context.growing : null;
    const labelled = context.streaming && /\[[^]*\]/.test(text);
    if (!growing && labelled && text.includes('![')) growing = { source: '', start: start ?? 0, linksUntil: -1, bareUntil: -1, linkedFrom: 0 };
    if (!growing && !labelled && /:\/\/|www\.|@/i.test(text)) linkLeftAddresses(node);
    context = { ...context, growing, labelled };
  }
  const isHeld = (): boolean => !!context.growing && isUnproven(node, context.growing);
  // A list and a table are drawn whole, down to their items and cells, or not at all.
  const levels = node.type === 'table' ? 2 : node.type === 'list' ? 1 : 0;
  if (context.depth + levels > MARKDOWN_MAX_DEPTH && 'children' in node) {
    const text = textNode(oneLine(markdownText(node)));
    return [['list', 'blockquote', 'table'].includes(node.type) ? { type: 'paragraph', children: [text as never] } : text];
  }
  const inside = (children: readonly MarkdownNode[], linked = context.linked): never[] =>
    children.flatMap((child) => drawable(child, { ...context, depth: context.depth + 1, linked })) as never[];
  const link = (url: string, title: string | null | undefined, children: readonly MarkdownNode[]): MarkdownNode[] => {
    const safe = isSafeMarkdownHref(url) && !isHeld();
    // While it grows, an address that is not proven may still come: an image inside is not a link of its own.
    const label = inside(children, safe || context.linked || context.streaming);
    return safe ? [{ type: 'link', url: url.trim(), title, children: label }] : label;
  };
  const image = (url: string, title: string | null | undefined, alt: string | null | undefined): MarkdownNode[] => {
    if (!isSafeMarkdownHref(url) || isHeld()) return alt ? [textNode(alt)] : [];
    const linked = context.linked || context.labelled || (node.position?.start.offset ?? 0) >= (context.growing?.linkedFrom ?? Infinity);
    const drawn: MarkdownImage = { type: 'image', url: url.trim(), title, alt, linked };
    return [drawn];
  };
  switch (node.type) {
    case 'text':
    case 'html':
      return [textNode(oneLine(node.value))];
    case 'code':
      return [{ ...node, value: node.value.replace(/\r\n?/g, '\n') }];
    case 'link':
      return link(node.url, node.title, node.children);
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
      let left = MAX_EMPTY_CELLS - context.emptyCells;
      for (const { children } of rows) for (; children.length < columns && left > 0; left -= 1) children.push({ type: 'tableCell', children: [] });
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
 * Adds the definitions of some blocks to the ones already known; the first one of a name wins.
 *
 * @param blocks - Raw blocks, in document order.
 * @param known - Definitions by identifier; changed in place.
 * @param until - Offset of the last line end of a growing source: the address of a definition after it is still being written.
 */
export function collectDefinitions(blocks: readonly MarkdownNode[], known: Map<string, Definition>, until = Infinity): void {
  const pending: MarkdownNode[] = [...blocks].reverse();
  for (let next = pending.pop(); next; next = pending.pop()) {
    if (next.type === 'definition') {
      if (!known.has(next.identifier) && (next.position?.end.offset ?? Infinity) <= until) known.set(next.identifier, next);
    } else if (next.type === 'blockquote' || next.type === 'list' || next.type === 'listItem') pending.push(...[...next.children].reverse());
  }
}

/** What {@link drawableBlocks} knows of the source around the root. */
export interface DrawOptions {
  /** Blocks of the root to draw, all of them by default. */
  readonly blocks?: readonly RootContent[];
  /** Definitions of the text before the root. */
  readonly known?: ReadonlyMap<string, Definition>;
  /** See {@link collectDefinitions}. Only for a growing source: what a later definition may change is not linked. */
  readonly definitionsUntil?: number;
  /** The leaf that is growing, if any. */
  readonly growing?: GrowingLeaf | null;
  /** Empty cells already added to the first block, a table whose first rows are not in the root. */
  readonly emptyCells?: number;
}

/**
 * Turns raw blocks into the ones to draw.
 *
 * @param root - Tree the blocks belong to; its definitions give the references their address. Its nodes may be changed.
 * @param options - What is known of the source around it.
 * @returns The blocks in document order.
 */
export function drawableBlocks(root: Root, { blocks = root.children, known, definitionsUntil, growing = null, emptyCells = 0 }: DrawOptions = {}): MarkdownNode[] {
  const definitions = new Map(known);
  collectDefinitions(root.children, definitions, definitionsUntil);
  return blocks.flatMap((block, index) => drawable(block, { definitions, growing, streaming: definitionsUntil !== undefined, labelled: false, emptyCells: index ? 0 : emptyCells, depth: 1, linked: false }));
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

/** Names of the references a source uses, normalized as the reader normalizes them. */
function referencedNames(source: string): Set<string> {
  const names = new Set<string>();
  for (const [, label] of source.matchAll(/\[([^[\]]*)\]/g)) {
    const name = label.replace(/\s+/g, ' ').trim().toLowerCase();
    if (name) names.add(name);
  }
  return names;
}

/**
 * Lets the parts of one document that are read apart use the definitions of each other.
 *
 * @param sources - The parts, in document order.
 * @returns The parts, each one after only the definitions of the other parts whose name it uses, which draw nothing.
 */
export function shareDefinitions(sources: readonly string[]): string[] {
  if (sources.length < 2 || !sources.some((source) => source.includes(']:'))) return [...sources];
  const shared = new Map<string, { line: string; from: number }>();
  for (const [index, source] of sources.entries()) {
    const text = limitLineMarkers(source);
    const found = new Map<string, Definition>();
    collectDefinitions(readMarkdown(text).children, found);
    for (const [name, { position }] of found) {
      // Those of a footnote are drawn as text. The line of a quote starts with its marker.
      if (name.startsWith('^') || shared.has(name) || !position) continue;
      shared.set(name, { line: text.slice(position.start.offset, position.end.offset).replace(/\r?\n[ \t>]*/g, ' '), from: index });
    }
  }
  if (!shared.size) return [...sources];
  const used = sources.map(referencedNames);
  return sources.map((source, index) => {
    const prefix = [...shared]
      .filter(([name, definition]) => definition.from !== index && used[index].has(name))
      .map(([, definition]) => definition.line)
      .join('\n');
    return prefix ? `${prefix}\n\n${source}` : source;
  });
}
