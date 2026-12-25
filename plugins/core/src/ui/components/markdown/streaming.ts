/**
 * @module harness-core/ui/components/markdown/streaming
 * @description Reads a Markdown source that is still growing.
 * @summary Draws the syntax still open at the end as if it were closed, and reads again only the last blocks. No
 * `@angular/*` import.
 */
import type { Root } from 'mdast';
import { drawableBlocks, isLiteralLink, limitLineMarkers, readMarkdown, type MarkdownNode } from './parse';

/** What a marker follows when it is ordinary text: a word, a path, a glob or another marker. */
const NOT_BEFORE_OPENER = /[\p{Script=Latin}\d_*/\\.=@#$~+]/u;
/** What an opening marker is never followed by. */
const NOT_AFTER_OPENER = /[\s.,;:!?)\]}/]/;

/** Whether `[label](address` has no end yet: an address may hold balanced parentheses. */
function targetIsOpen(text: string, open: number, end: number): boolean {
  let depth = 0;
  for (let index = open; index < end; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === '(') depth += 1;
    else if (text[index] === ')' && (depth -= 1) === 0) return false;
  }
  return true;
}

/** The last paragraph, heading or cell, when the source ends in it. */
function lastRun(root: Root): MarkdownNode | undefined {
  let node: MarkdownNode | undefined = root;
  while (node && 'children' in node && !['paragraph', 'heading', 'tableCell'].includes(node.type)) node = node.children.at(-1);
  return node && 'children' in node ? node : undefined;
}

/** A source with its open syntax closed. */
export interface CompletedMarkdown {
  /** The source to read. */
  readonly source: string;
  /** Where the written text ends in it; after that come only the added markers. */
  readonly end: number;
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
  const written = { source: text, end: text.trimEnd().length };
  // A blank line ended the last block.
  if (/\n[ \t>]*\n[ \t>]*$/.test(text)) return written;
  const run = lastRun(root);
  const start = run?.position?.start.offset;
  if (!run || start === undefined || (run.position?.end.offset ?? 0) < written.end) return written;
  // `text` and `-` below it: the start of a list or a rule, not yet the underline of a heading.
  const underline = run.type === 'heading' && text[start] !== '#' ? /\n[ \t>]*(?:-+|=+)[ \t]*$/.exec(text) : null;
  if (underline) return completeMarkdown(text.slice(0, underline.index));
  if (run.type === 'tableCell' && /(?<!\\)\|$/.test(text.trimEnd())) return written;

  // What the reader left as text holds every marker with no pair; what has one is already another node.
  const texts: [number, number][] = [];
  const closed: number[] = [];
  const walk = (node: MarkdownNode): void => {
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (node.type === 'text' && from !== undefined && to !== undefined) texts.push([from, to]);
    if (['inlineCode', 'strong', 'delete', 'link'].includes(node.type) && from !== undefined && !isLiteralLink(node)) closed.push(from);
    if ('children' in node) node.children.forEach(walk);
  };
  walk(run);
  /** Whether a formatted piece comes after an opener, not right after it: the opener is then ordinary text. */
  const isLone = (after: number): boolean => closed.some((at) => at > after);

  let end = written.end;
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
        const close = text.slice(0, end).indexOf(']', index + 1);
        const isOpen = close < 0 || close + 1 === end || (text[close + 1] === '(' && targetIsOpen(text, close + 1, end));
        if (!isOpen || (close < 0 ? isLone(index + 1) : text.slice(index + 1, close).includes('['))) continue;
        removed.push([text[index - 1] === '!' ? index - 1 : index, index + 1]);
        if (close >= 0) end = close;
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
  if (end === written.end && !removed.length && !openers.length) return written;
  let source = visible(0, end);
  if (openers.length) source = source.trimEnd().replace(/(?<!\\)((?:\\\\)*)\\$/, '$1');
  return { source: source + openers.reverse().map(({ closer }) => closer).join(''), end: source.trimEnd().length };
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

/** The list or table that is growing, when its first parts can no longer change. */
interface HeldParts {
  /** Items, or rows after the header. */
  readonly parts: readonly MarkdownNode[];
  readonly spread: boolean;
  readonly start: number | null | undefined;
  /** The first two lines of a table: its other rows are read under them. */
  readonly head: string;
}

/**
 * Reads one growing source. A block, an item of a list or a row of a table is read again only while it is one of
 * the last two, so the work does not grow with the square of the answer; a reference whose definition is in another
 * part shows as written until the end.
 *
 * ponytail: a paragraph, or an item with all it holds, is read whole while it grows; cut it too if a very long one lags.
 */
export class StreamingMarkdown {
  private text = '';
  /** Where the part still read starts. */
  private start = 0;
  private stable: MarkdownNode[] = [];
  private held: HeldParts | null = null;
  private blocks: MarkdownNode[] = [];
  private fence: OpenFence | null = null;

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
    }
    this.text = text;
    if (this.fence && !this.fence.closer.test(text.slice(this.fence.line))) {
      const value = text.slice(this.fence.content).replace(/\r\n?/g, '\n').replace(/\n$/, '');
      this.fence.line = Math.max(this.fence.line, text.lastIndexOf('\n') + 1);
      const code = this.blocks.at(-1) as MarkdownNode & { type: 'code' };
      return (this.blocks = [...this.blocks.slice(0, -1), { ...code, value }]);
    }

    let tail = this.tail();
    let root = readMarkdown(tail);
    // The first pass keeps the blocks that ended, the second the parts of a list or table that did.
    while (this.keep(root, tail)) {
      tail = this.tail();
      root = readMarkdown(tail);
    }
    const { source, end } = completeMarkdown(tail, root);
    const read = source === tail ? root : readMarkdown(source);
    // An address that may still grow is not a link yet.
    const settled = source.slice(0, end).replace(/[?!.,:;*_~'")&]+$/, '').length - 1;
    this.blocks = [...this.stable, ...this.joined(drawableBlocks(read, read.children, /\s$/.test(tail) ? Infinity : settled))];
    this.fence = this.openFence(root, tail);
    return this.blocks;
  }

  private tail(): string {
    return (this.held?.head ?? '') + this.text.slice(this.start);
  }

  /** Blocks of the tail, the first one with the parts held of it. */
  private joined(blocks: MarkdownNode[]): MarkdownNode[] {
    const [first, ...others] = blocks;
    if (!this.held || !first) return blocks;
    const { parts, spread, start } = this.held;
    if (first.type === 'list') return [{ ...first, start, spread: spread || !!first.spread, children: [...parts, ...first.children] as never[] }, ...others];
    if (first.type === 'table') return [{ ...first, children: [first.children[0], ...parts, ...first.children.slice(1)] as never[] }, ...others];
    return blocks;
  }

  /** Keeps what can no longer change and moves the start of the tail after it; `false` when there is nothing to keep. */
  private keep(root: Root, tail: string): boolean {
    const block = root.children.at(-1);
    const head = block?.type === 'table' ? 1 : 0;
    const parts = block?.type === 'list' || block?.type === 'table' ? block.children : [];
    // An indented marker would be read another way at the start of a source.
    const cut = parts.length > UNSTABLE + head ? parts.at(-UNSTABLE)?.position?.start : undefined;
    const lines = head && block ? /^.*\r?\n.*\r?\n/.exec(tail.slice(block.position?.start.offset)) : [''];
    const holds = block && cut?.offset !== undefined && cut.column === 1 && lines ? { cut: cut.offset, head: lines[0] } : null;

    const ended = root.children.slice(0, holds ? -1 : -UNSTABLE);
    const last = ended.at(-1)?.position?.end.offset;
    const before = this.held?.head.length ?? 0;
    if (last !== undefined) {
      this.stable = [...this.stable, ...this.joined(drawableBlocks(root, ended))];
      this.start += last - before;
      this.held = null;
      return true;
    }
    if (!holds) return false;
    const [drawn] = this.joined(drawableBlocks(root, [block!])) as (MarkdownNode & { type: 'list' | 'table' })[];
    this.held = {
      parts: drawn.children.slice(head, -UNSTABLE),
      spread: drawn.type === 'list' && !!drawn.spread,
      start: drawn.type === 'list' ? drawn.start : null,
      head: holds.head,
    };
    this.start += holds.cut - before;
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
