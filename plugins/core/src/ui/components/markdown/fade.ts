/**
 * @module harness-core/ui/components/markdown/fade
 * @description Which visible text of a streaming answer is new.
 * @summary Compares the visible text of two reads of the same growing source and cuts the texts of the
 * tree into the text already shown and the parts that still fade in.
 */
import type { MarkdownNode } from './parse';
import { MARKDOWN_FADE_MS } from './theme';

/** Text added by one update: it goes from `start` to the next fade, or to the end of the visible text. */
export interface MarkdownFade {
  readonly start: number;
  readonly at: number;
}

/** A text of the tree, plain or inline code. */
export interface MarkdownTextNode {
  readonly value: string;
}

/** A text cut into the text already shown and the parts still fading. */
export interface MarkdownPieces {
  readonly shown: string;
  readonly fading: readonly { readonly fade: MarkdownFade; readonly text: string }[];
}

/** What one update leaves for the next one to compare with. */
export interface MarkdownFadeState {
  readonly text: string;
  /** Where each text is in the tree (kind and position of all that holds it, which is what keeps its element), and its length. */
  readonly places: readonly { readonly place: string; readonly size: number }[];
  readonly visible: string;
  readonly fades: readonly MarkdownFade[];
  /** Only the texts that have a fading part. */
  readonly pieces: ReadonlyMap<MarkdownTextNode, MarkdownPieces>;
}

/** Characters that leave the visible text, or come back to it, when Markdown reads them another way. */
const MARKER = /[\s*_~`[\]()#>|+-]/;

/** The texts of the blocks in document order, each with its place; fenced code is not one of them. */
function textsOf(blocks: readonly MarkdownNode[]): { node: MarkdownTextNode; place: string }[] {
  const texts: { node: MarkdownTextNode; place: string }[] = [];
  const walk = (nodes: readonly MarkdownNode[], parent: string): void =>
    nodes.forEach((node, index) => {
      const place = `${parent}/${index}${node.type}`;
      if (node.type === 'text' || node.type === 'inlineCode') texts.push({ node, place });
      else if ('children' in node) walk(node.children, place);
    });
  walk(blocks, '');
  return texts;
}

/** Where the text not shown before starts in `after`, skipping the markers that only one side has. */
function newTextStart(before: string, after: string): number {
  let index = 0;
  for (let old = 0; old < before.length && index < after.length; ) {
    if (before[old] === after[index]) {
      old += 1;
      index += 1;
    } else if (MARKER.test(before[old])) old += 1;
    else if (MARKER.test(after[index])) index += 1;
    else break;
  }
  return index;
}

/**
 * Computes the fades of an update.
 *
 * @param text - Markdown source.
 * @param blocks - The same source, read.
 * @param streaming - Whether the source is still growing.
 * @param previous - State of the update before; without it nothing is new.
 * @returns The state of this update. A source that was replaced, or that ended, has no fade.
 */
export function nextFadeState(
  text: string,
  blocks: readonly MarkdownNode[],
  streaming: boolean,
  previous?: MarkdownFadeState
): MarkdownFadeState {
  const texts = textsOf(blocks);
  const places = texts.map(({ node, place }) => ({ place, size: node.value.length }));
  const visible = texts.map(({ node }) => node.value).join('');
  const pieces = new Map<MarkdownTextNode, MarkdownPieces>();
  const still = { text, places, visible, fades: [], pieces };
  if (!streaming || !previous || !text.startsWith(previous.text)) return still;

  const now = performance.now();
  // A text that changes place, whole or a part of it (a label that becomes a link), gets a new element, which would restart
  // a running fade: end the running fades instead.
  const extended =
    visible.startsWith(previous.visible) &&
    previous.places.every(({ place, size }, index) => place === places[index]?.place && size <= places[index].size);
  const fades = extended ? previous.fades.filter((fade) => now - fade.at < MARKDOWN_FADE_MS) : [];
  let start = newTextStart(previous.visible, visible);
  // Never cut a character in two.
  if (/^[\uDC00-\uDFFF]/.test(visible.slice(start, start + 1))) start -= 1;
  if (start < visible.length) fades.push({ start, at: now });
  if (fades.length === 0) return still;

  let from = 0;
  for (const { node } of texts) {
    const to = from + node.value.length;
    if (to > fades[0].start) {
      const fading = fades
        .map((fade, index) => ({
          fade,
          text: visible.slice(Math.max(from, fade.start), Math.min(to, fades[index + 1]?.start ?? to)),
        }))
        .filter((piece) => piece.text);
      pieces.set(node, { shown: visible.slice(from, Math.max(from, fades[0].start)), fading });
    }
    from = to;
  }
  return { ...still, fades };
}
