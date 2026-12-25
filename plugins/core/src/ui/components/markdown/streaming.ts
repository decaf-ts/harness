/**
 * @module harness-core/ui/components/markdown/streaming
 * @description Reads a Markdown source that is still growing.
 * @summary Draws the syntax still open at the end as if it were closed, and reads again only the last blocks. No
 * `@angular/*` import.
 */
import type { Definition, Paragraph, Root } from 'mdast';
import { ADDRESS_STOP, collectDefinitions, drawableBlocks, isLiteralLink, limitLineMarkers, readMarkdown, type GrowingLeaf, type MarkdownNode } from './parse';

/** What a marker follows when it is ordinary text: a word, a path, a glob or another marker. */
const NOT_BEFORE_OPENER = /[\p{Script=Latin}\d_*/\\.=@#$~+]/u;
/** What an opening marker is never followed by. */
const NOT_AFTER_OPENER = /[\s.,;:!?)\]}/]/;

/** The last paragraph, heading or cell, when the source ends in it; `within` stops at an outer node. */
function lastRun(root: Root, within = ['paragraph', 'heading', 'tableCell']): MarkdownNode | undefined {
  let node: MarkdownNode | undefined = root;
  while (node && 'children' in node && !within.includes(node.type)) node = node.children.at(-1);
  return node && 'children' in node ? node : undefined;
}

/** A paragraph that starts as the definition of a reference and has no end yet: `[name]: address "tit`. */
const OPEN_DEFINITION = /^\[(?!\^)(?:\\.|[^\\[\]])+\]:\s*(?:<[^<>\n]*|\S*)(?:\s+(?:"(?:\\.|[^\\"])*|'(?:\\.|[^\\'])*|\((?:\\.|[^\\()])*)?)?$/;

/** What the reader left as text in a leaf holds every marker with no pair; what has one is already another node. */
interface LeafSyntax {
  /** Start and end of each text. */
  readonly texts: readonly (readonly [number, number])[];
  /** End of each `[` that has one. */
  readonly brackets: ReadonlyMap<number, number>;
  /** Every `[`, in order. */
  readonly openers: readonly number[];
  /** Start of the last code, bold, strikethrough or link. */
  readonly lastClosed: number;
  /** Whether the `[` at a place may still be the label of a link or image: it has no end, or its address has none. */
  isOpen(bracket: number): boolean;
}

function leafSyntax(text: string, leaf: MarkdownNode, end: number): LeafSyntax {
  const texts: [number, number][] = [];
  let lastClosed = -1;
  const walk = (node: MarkdownNode): void => {
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (from === undefined || to === undefined) return;
    if (node.type === 'text') texts.push([from, to]);
    if (['inlineCode', 'strong', 'delete', 'link'].includes(node.type) && !isLiteralLink(node)) lastClosed = Math.max(lastClosed, from);
    // What is inside `<address>` is not syntax.
    if ('children' in node && !(node.type === 'link' && text[from] === '<')) node.children.forEach(walk);
  };
  walk(leaf);

  const brackets = new Map<number, number>();
  const openers: number[] = [];
  const waiting: number[] = [];
  for (const [from, to] of texts) {
    for (let index = from; index < Math.min(to, end); index += 1) {
      if (text[index] === '\\') index += 1;
      else if (text[index] === '[') waiting.push(openers[openers.push(index) - 1]);
      else if (text[index] === ']' && waiting.length) brackets.set(waiting.pop()!, index);
    }
  }
  // An address may hold balanced parentheses.
  const parentheses = new Set<number>();
  const open: number[] = [];
  for (let index = openers[0] ?? end; index < end; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === '(') open.push(index);
    else if (text[index] === ')' && open.length) parentheses.add(open.pop()!);
  }
  const isOpen = (bracket: number): boolean => {
    const next = (brackets.get(bracket) ?? end) + 1;
    if (next >= end) return true;
    if (text[next] === '(') return !parentheses.has(next);
    return text[next] === '[' && (brackets.get(next) ?? end) + 1 >= end;
  };
  return { texts, brackets, openers, lastClosed, isOpen };
}

/** Where a code span or a tag with no end starts, or an image with none: any of them may still take in what comes after it. */
function firstTaker(text: string, { texts, openers, isOpen }: LeafSyntax, end: number): number {
  const image = openers.find((at) => text[at - 1] === '!' && isOpen(at)) ?? Infinity;
  for (const [from, to] of texts) {
    for (let index = from; index < Math.min(to, end, image); index += 1) {
      if (text[index] === '\\') index += 1;
      else if (text[index] === '`' || (text[index] === '<' && /[a-z/!?]/i.test(text[index + 1] ?? ''))) return index;
    }
  }
  return image;
}

/** A source with its open syntax closed. */
export interface CompletedMarkdown {
  /** The source to read. */
  readonly source: string;
  /** What is at its end, when the next text may still change it. */
  readonly growing: GrowingLeaf | null;
}

/**
 * Closes the inline syntax that is still open at the end of a growing source, so that it is formatted at once
 * instead of showing its markers.
 *
 * @param text - Markdown source that is still growing.
 * @param root - The same source, read.
 * @returns The source with its open strong, emphasis, strikethrough or code closed, a marker with nothing after
 * it removed, and an open link reduced to its label. A partial address is never kept. Lone markers that are
 * ordinary text (`2 * 3`, `snake_case`) stay as they are.
 */
export function completeMarkdown(text: string, root: Root = readMarkdown(text)): CompletedMarkdown {
  const written = text.trimEnd().length;
  // A blank line ended the last block.
  if (/\n[ \t>]*\n[ \t>]*$/.test(text)) return { source: text, growing: null };
  const leaf = lastRun(root);
  const start = leaf?.position?.start.offset;
  const after = leaf?.position?.end.offset ?? 0;
  if (!leaf || start === undefined) return { source: text, growing: null };
  // The line under the header of a table is still being written: it may not be a table.
  const table = leaf.type === 'tableCell' ? lastRun(root, ['table']) : undefined;
  if (table?.type === 'table' && table.children.length === 1 && !/\n.*\n/.test(text.slice(after))) {
    return { source: text, growing: { source: text, start: table.position?.start.offset ?? 0, linksUntil: -1, bareUntil: -1, linkedFrom: 0 } };
  }
  if (after < written) return { source: text, growing: null };
  // `text` and `-` below it: the start of a list or a rule, not yet the underline of a heading.
  const underline = leaf.type === 'heading' && text[start] !== '#' ? /\n[ \t>]*(?:-+|=+)[ \t]*$/.exec(text) : null;
  if (underline) return completeMarkdown(text.slice(0, underline.index));
  if (leaf.type === 'tableCell' && /(?<!\\)\|$/.test(text.trimEnd())) return { source: text, growing: null };
  if (leaf.type === 'paragraph' && OPEN_DEFINITION.test(text.slice(start, written))) return { source: text.slice(0, start), growing: null };

  const syntax = leafSyntax(text, leaf, written);
  const { texts, brackets, openers: labels, isOpen } = syntax;
  /** Whether a formatted piece comes after an opener, not right after it: the opener is then ordinary text. */
  const isLone = (after: number): boolean => syntax.lastClosed > after;

  let end = written;
  const removed: [number, number][] = [];
  const openers: { at: number; size: number; closer: string }[] = [];
  scan: for (const [from, to] of texts) {
    for (let index = from; index < Math.min(to, end); index += 1) {
      const char = text[index];
      if (char === '\\') {
        index += 1;
        continue;
      }
      if (char === '[') {
        const close = brackets.get(index);
        if (!isOpen(index)) continue;
        // `[![`: an image in the label of a link. Before another `[`, or in `[0, 1)`, one with no end is ordinary text.
        const holdsImage = text.startsWith('![', index + 1);
        if (close === undefined && !holdsImage && (isLone(index + 1) || labels[labels.length - 1] > index || /^[^(]*\)/.test(text.slice(index, end)))) continue;
        removed.push([text[index - 1] === '!' ? index - 1 : index, index + 1]);
        if (close !== undefined) end = close;
        continue;
      }
      if (!'`*_~'.includes(char)) continue;
      let size = 1;
      // Only inside this text: `**bold*` is read as a `*` and an emphasis.
      while (index + size < to && text[index + size] === char) size += 1;
      const at = index;
      index += size - 1;
      if (at + size >= end) {
        if (char !== '~' || size === 2 || openers.some(({ closer }) => closer === '~~')) end = at;
        break scan;
      }
      if (char === '`') {
        if (/\s/.test(text[at + size])) continue;
        openers.push({ at, size, closer: '`'.repeat(size) });
        break scan;
      }
      if (char === '~' ? size !== 2 : size > 3) continue;
      if ((at > 0 && NOT_BEFORE_OPENER.test(text[at - 1])) || NOT_AFTER_OPENER.test(text[at + size])) continue;
      if (size === 1 && isLone(at + size)) continue;
      openers.push({ at, size, closer: char.repeat(size) });
    }
  }

  const visible = (from: number, to: number): string => {
    let kept = '';
    for (const [cut, next] of removed) {
      if (cut < from || cut >= to) continue;
      kept += text.slice(from, cut);
      from = next;
    }
    return kept + text.slice(from, to);
  };
  // An opener with nothing after it is not drawn.
  for (let last = openers.at(-1); last && !visible(last.at + last.size, end).trim(); last = openers.at(-1)) {
    end = last.at;
    openers.pop();
  }

  const isWritten = end === written && !removed.length && !openers.length;
  let source = isWritten ? text : visible(0, end);
  /** A place of the text in the source, after what was removed before it. */
  const placeOf = (at: number): number => removed.reduce((place, [from, to]) => (from < at ? place - (Math.min(to, at) - from) : place), at);
  const linkedFrom = placeOf(labels.find(isOpen) ?? Infinity);
  // An address written alone ends at a space; a `[` after it, removed or not, may be a part of it.
  let bareUntil = Math.min(source.length, linkedFrom) - 1;
  while (bareUntil >= start && !/\s/.test(source[bareUntil]) && !ADDRESS_STOP.test(source[bareUntil])) bareUntil -= 1;
  if (openers.length) {
    const kept = source.trimEnd().replace(/(?<!\\)((?:\\\\)*)\\$/, '$1');
    // The `\` left out was a part of the address before it.
    if (kept.length < source.trimEnd().length) bareUntil = Math.min(bareUntil, kept.length - 1);
    source = kept + openers.reverse().map(({ closer }) => closer).join('');
  }
  return {
    source,
    growing: { source, start, linksUntil: placeOf(firstTaker(text, syntax, written)), bareUntil, linkedFrom },
  };
}

/** Text of a paragraph read again before the part that ended is kept, and the most read again when a marker has no pair. */
const LONG_PARAGRAPH = 400;
const LONGEST_PARAGRAPH = 2000;
/** A word before the rest of a paragraph, so that it does not read as the start of a list or a heading. */
const REST_HEAD = 'a ';

/** A place in a growing paragraph where what comes before is read the same whatever comes after. */
interface ParagraphCut {
  /** Offset of a space. */
  readonly at: number;
  /** Where a code span, tag or image before it starts and has no end: no address after that is proven. */
  readonly taker: number;
  /** The same for a `[`, and only for an address written alone. */
  readonly label: number;
}

/** The last place where a long paragraph can be cut, if any. */
function cutOf(text: string, paragraph: Paragraph): ParagraphCut | null {
  const start = paragraph.position?.start.offset ?? 0;
  const end = paragraph.position?.end.offset ?? 0;
  if (end - start < LONG_PARAGRAPH) return null;
  const syntax = leafSyntax(text, paragraph, end);
  // A marker that may still find its pair. `_` after a letter and any marker before a space open nothing.
  let marker = Infinity;
  for (const [from, to] of syntax.texts) {
    for (let index = from; index < to && marker === Infinity; index += 1) {
      if (text[index] === '\\') index += 1;
      else if (/[*_~]/.test(text[index])) {
        const at = index;
        while (text[index + 1] === text[at]) index += 1;
        const opens = !/\s/.test(text[index + 1] ?? '') && !(text[at] === '_' && /[\p{L}\p{N}]/u.test(text[at - 1] ?? '')) && (text[at] !== '~' || index > at);
        if (opens) marker = at;
      }
    }
  }
  const label = OPEN_DEFINITION.test(text.slice(start, end)) ? start : (syntax.openers.find(syntax.isOpen) ?? Infinity);
  const taker = firstTaker(text, syntax, end);
  // The line may still become the header of a table, or the paragraph a definition.
  const lastSpace = (until: number): number => {
    for (const { type, position } of [...paragraph.children].reverse()) {
      if (type !== 'text' || position?.start.offset === undefined || position.end.offset === undefined) continue;
      for (let index = Math.min(position.end.offset - 2, until); index > Math.max(position.start.offset, start); index -= 1) {
        if (text[index] !== ' ' || /[\s\\]/.test(text[index - 1]) || /\s/.test(text[index + 1])) continue;
        if (!text.slice(text.lastIndexOf('\n', index) + 1, index).includes('|')) return index;
      }
    }
    return -1;
  };
  const at = lastSpace(Math.min(marker, label, taker) - 1);
  if (at - start > LONG_PARAGRAPH / 2) return { at, taker: Infinity, label: Infinity };
  if (end - start < LONGEST_PARAGRAPH) return null;
  const forced = lastSpace(end - LONG_PARAGRAPH);
  return forced - start > LONG_PARAGRAPH / 2 ? { at: forced, taker: taker < forced ? taker : Infinity, label: label < forced ? label : Infinity } : null;
}

/** A fence at the end of the source that did not close: its next text is code, with no need to read it again. */
interface OpenFence {
  readonly content: number;
  readonly closer: RegExp;
  /** Start of the last line read: the closing fence may still be growing there. */
  line: number;
}

/** Blocks, items of a list or rows of a table at the end that the next text may still change: the last one, and one more to be safe. */
const UNSTABLE = 2;

/** Offset of the last line end. */
function lastLineEnd(text: string): number {
  return Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'));
}

/** Where the last items or rows of a list or table start, and what is read before them. */
function partsOf(block: Root['children'][number], tail: string): { at: number; head: string } | null {
  if (block.type !== 'list' && block.type !== 'table') return null;
  const header = block.type === 'table' ? 1 : 0;
  const cut = block.children.length > UNSTABLE + header ? block.children.at(-UNSTABLE)?.position?.start : undefined;
  if (cut?.offset === undefined) return null;
  // From the start of the line: without its spaces an item would hold the next one. Under a tab or more spaces it would be code.
  const at = cut.offset - (cut.column - 1);
  if (at < 0 || !/^ {0,3}$/.test(tail.slice(at, cut.offset))) return null;
  const lines = header ? /^.*\r?\n.*\r?\n/.exec(tail.slice(block.position?.start.offset)) : [''];
  return lines && { at, head: lines[0] };
}

/** The list, table or paragraph that is growing, when its first parts can no longer change. */
interface HeldParts {
  readonly type: 'list' | 'table' | 'paragraph';
  /** Items, rows after the header, or what the paragraph holds. */
  readonly parts: readonly MarkdownNode[];
  readonly spread: boolean;
  readonly start: number | null | undefined;
  /** Read before the rest: the first two lines of a table, or a word for a paragraph. */
  readonly head: string;
  /** Where the block starts. */
  readonly from: number;
  /** Empty cells added to the rows held. */
  readonly emptyCells: number;
  /** Whether a paragraph left something open before the rest; see {@link ParagraphCut}. */
  readonly takes: boolean;
  readonly labels: boolean;
}

/**
 * Reads one growing source. A block, an item of a list or a row of a table is read again only while it is one of
 * the last two, and a long paragraph only from the last space with nothing open before it, so the work does not grow with the
 * square of the answer; a reference whose definition is in another part shows as written until the end.
 *
 * ponytail: a quote, or an item with all it holds, is read whole while it grows; cut them too if a very long one lags.
 */
export class StreamingMarkdown {
  private text = '';
  /** Where the part still read starts. */
  private start = 0;
  private stable: MarkdownNode[] = [];
  private held: HeldParts | null = null;
  private blocks: MarkdownNode[] = [];
  private fence: OpenFence | null = null;
  /** Definitions of the text that is not read again. */
  private known = new Map<string, Definition>();

  /** @param read - Reads a source into the raw tree; a test counts with it what is read again. */
  constructor(private readonly read: (source: string) => Root = readMarkdown) {}

  /**
   * Reads the source as it is now.
   *
   * @param text - The whole source. One that does not continue the text before starts over.
   * @returns Blocks in document order; the ones that can no longer change are the same objects as before.
   */
  update(text: string): readonly MarkdownNode[] {
    text = limitLineMarkers(text);
    if (text === this.text) return this.blocks;
    if (!text.startsWith(this.text)) {
      this.start = 0;
      this.stable = [];
      this.held = null;
      this.fence = null;
      this.known = new Map();
    }
    this.text = text;
    if (this.fence && !this.fence.closer.test(text.slice(this.fence.line))) {
      const value = text.slice(this.fence.content).replace(/\r\n?/g, '\n').replace(/\n$/, '');
      this.fence.line = Math.max(this.fence.line, text.lastIndexOf('\n') + 1);
      const code = this.blocks.at(-1) as MarkdownNode & { type: 'code' };
      return (this.blocks = [...this.blocks.slice(0, -1), { ...code, value }]);
    }

    let tail = this.tail();
    let root = this.read(tail);
    // The paragraph became a table: its first line is needed whole.
    if (this.held?.type === 'paragraph' && !['paragraph', 'heading'].includes(root.children[0]?.type)) {
      this.start = this.held.from;
      this.held = null;
      tail = this.tail();
      root = this.read(tail);
    }
    // The first pass keeps the blocks that ended, the second the parts of a list, table or paragraph that did.
    while (this.keep(root, tail)) {
      tail = this.tail();
      root = this.read(tail);
    }
    const { source, growing } = completeMarkdown(tail, root);
    const read = source === tail ? root : this.read(source);
    const last = read.children.at(-1);
    // Without the marker cut from its end the line became the one under a header: it may not be a table.
    const isHeader = growing && last?.type === 'table' && root.children.at(-1)?.type !== 'table' && (last.position?.end.offset ?? 0) > growing.start;
    const leaf = isHeader ? { ...growing, start: last.position?.start.offset ?? 0, linksUntil: -1 } : growing;
    this.blocks = [...this.stable, ...this.joined(this.draw(read, tail, undefined, leaf))];
    this.fence = this.openFence(root, tail);
    return this.blocks;
  }

  private tail(): string {
    return (this.held?.head ?? '') + this.text.slice(this.start);
  }

  private draw(root: Root, tail: string, blocks?: Root['children'], growing: GrowingLeaf | null = null): MarkdownNode[] {
    const { takes, labels, emptyCells } = this.held ?? {};
    const options = { known: this.known, definitionsUntil: lastLineEnd(tail), emptyCells };
    if (!takes && !labels) return drawableBlocks(root, { ...options, blocks, growing });
    // The rest of a paragraph comes after what was left open in it, also once it ended.
    const rest = { source: tail, start: 0, linksUntil: Infinity, bareUntil: Infinity, linkedFrom: Infinity, ...(growing?.start === 0 ? growing : {}) };
    if (takes) rest.linksUntil = -1;
    if (labels) rest.bareUntil = rest.linkedFrom = -1;
    const [first, ...others] = blocks ?? root.children;
    return [...drawableBlocks(root, { ...options, blocks: first ? [first] : [], growing: rest }), ...drawableBlocks(root, { ...options, blocks: others, growing })];
  }

  /** Blocks of the tail, the first one with the parts held of it. */
  private joined(blocks: MarkdownNode[]): MarkdownNode[] {
    const [first, ...others] = blocks;
    if (!this.held || !first) return blocks;
    const { type, parts, spread, start } = this.held;
    if (type === 'list' && first.type === 'list') return [{ ...first, start, spread: spread || !!first.spread, children: [...parts, ...first.children] as never[] }, ...others];
    if (type === 'table' && first.type === 'table') return [{ ...first, children: [first.children[0], ...parts, ...first.children.slice(1)] as never[] }, ...others];
    if (type === 'paragraph' && (first.type === 'paragraph' || first.type === 'heading')) return [{ ...first, children: this.joinedText(first.children) as never[] }, ...others];
    return blocks;
  }

  /** What the paragraph holds and the rest of it, without the word that was read before the rest. */
  private joinedText(rest: readonly MarkdownNode[]): MarkdownNode[] {
    const held = [...(this.held?.parts ?? [])];
    const [head, ...others] = rest;
    if (head?.type !== 'text') return [...held, ...rest];
    const value = head.value.slice(1);
    const last = held.at(-1);
    if (last?.type === 'text') held[held.length - 1] = { ...last, value: last.value + value };
    else if (value) held.push({ ...head, value });
    return [...held, ...others];
  }

  /** Keeps what can no longer change and moves the start of the tail after it; `false` when there is nothing to keep. */
  private keep(root: Root, tail: string): boolean {
    const block = root.children.at(-1);
    // The blocks before a definition may need its address, which is still being written.
    if (!block || (block.type === 'definition' && (block.position?.end.offset ?? 0) > lastLineEnd(tail))) return false;
    const cut = block.type === 'paragraph' ? cutOf(tail, block) : null;
    const holds = cut ? { at: cut.at, head: REST_HEAD } : partsOf(block, tail);

    const ended = root.children.slice(0, holds ? -1 : -UNSTABLE);
    const last = ended.at(-1)?.position?.end.offset;
    const before = this.held?.head.length ?? 0;
    if (last !== undefined) {
      this.stable = [...this.stable, ...this.joined(this.draw(root, tail, ended))];
      collectDefinitions(ended, this.known);
      this.start += last - before;
      this.held = null;
      return true;
    }
    if (!holds) return false;
    const from = this.held?.from ?? this.start + (block.position?.start.offset ?? 0);
    const held = { spread: false, start: null, emptyCells: 0, takes: false, labels: false, head: holds.head, from };
    if (cut) {
      // What comes before the cut ended, but not the paragraph.
      const source = tail.slice(0, cut.at);
      const leaf = { source, start: block.position?.start.offset ?? 0, linksUntil: cut.taker, bareUntil: cut.label, linkedFrom: cut.label };
      const [drawn] = this.joined(this.draw(this.read(source), tail, undefined, leaf)) as Paragraph[];
      const takes = cut.taker < Infinity || !!this.held?.takes;
      const labels = cut.label < Infinity || !!this.held?.labels;
      this.held = { ...held, type: 'paragraph', parts: drawn.children, takes, labels };
      // The word before the rest stands for all that comes before its space.
      this.start += cut.at + 1 - before;
      return true;
    }
    const [drawn] = this.draw(root, tail, [block]) as (MarkdownNode & { type: 'list' | 'table' })[];
    const parts = drawn.children.slice(drawn.type === 'table' ? 1 : 0, -UNSTABLE) as MarkdownNode[];
    // An added cell has no position.
    const added = drawn.type === 'table' ? parts.flatMap((row) => ('children' in row ? row.children : [])).filter(({ position }) => !position).length : 0;
    if (block.type === 'list') collectDefinitions(block.children.slice(0, -UNSTABLE), this.known);
    this.held = {
      ...held,
      type: drawn.type,
      parts: [...(this.held?.parts ?? []), ...parts],
      spread: !!this.held?.spread || (drawn.type === 'list' && !!drawn.spread),
      start: this.held ? this.held.start : drawn.type === 'list' ? drawn.start : null,
      emptyCells: (this.held?.emptyCells ?? 0) + added,
    };
    this.start += holds.at - before;
    return true;
  }

  private openFence(root: Root, tail: string): OpenFence | null {
    const block = root.children.at(-1);
    const at = block?.position?.start;
    if (block?.type !== 'code' || at?.offset === undefined || at.column !== 1) return null;
    const opening = /^(`{3,}|~{3,}).*\r?\n/.exec(tail.slice(at.offset));
    if (!opening) return null;
    const closer = new RegExp(`^ {0,3}${opening[1][0]}{${opening[1].length},}[ \\t]*$`, 'm');
    const content = this.start - (this.held?.head.length ?? 0) + at.offset + opening[0].length;
    return closer.test(this.text.slice(content)) ? null : { content, closer, line: Math.max(content, this.text.lastIndexOf('\n') + 1) };
  }
}
