/**
 * @module harness-chat/ui/components/markdown/fade
 * @description Which visible text of a streaming answer is new.
 * @summary Compares the visible text of two parses of the same growing source and cuts the inline
 * tokens into the text already shown and the parts that still fade in.
 */
import type { ChatMarkdownBlock, ChatMarkdownInline, ChatMarkdownList } from '../../../shared/markdown';
import { CHAT_MARKDOWN_FADE_MS } from './theme';

/** Text added by one update: it goes from `start` to the next fade, or to the end of the visible text. */
export interface ChatMarkdownFade {
  readonly start: number;
  readonly at: number;
}

/** An inline token cut into the text already shown and the parts still fading. */
export interface ChatMarkdownPieces {
  readonly shown: string;
  readonly fading: readonly { readonly fade: ChatMarkdownFade; readonly text: string }[];
}

/** What one update leaves for the next one to compare with. */
export interface ChatMarkdownFadeState {
  readonly text: string;
  readonly tokens: readonly ChatMarkdownInline[];
  readonly visible: string;
  readonly fades: readonly ChatMarkdownFade[];
  /** Only the tokens that have a fading part. */
  readonly pieces: ReadonlyMap<ChatMarkdownInline, ChatMarkdownPieces>;
}

/** Characters that leave the visible text, or come back to it, when Markdown reads them another way. */
const MARKER = /[\s*_`[\]()#>|+-]/;

/** Inline tokens in document order; fenced code is not one of them. */
function inlineTokens(blocks: readonly ChatMarkdownBlock[]): ChatMarkdownInline[] {
  const ofList = (list: ChatMarkdownList): ChatMarkdownInline[] =>
    list.items.flatMap((item) => [...item.inline, ...item.children.flatMap(ofList)]);
  return blocks.flatMap((block) => {
    switch (block.type) {
      case 'code':
      case 'hr':
        return [];
      case 'list':
        return ofList(block);
      case 'table':
        return [...block.header.flat(), ...block.rows.flat(2)];
      default:
        return block.inline;
    }
  });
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
 * @param blocks - The same source, parsed.
 * @param streaming - Whether the source is still growing.
 * @param previous - State of the update before; without it nothing is new.
 * @returns The state of this update. A source that was replaced, or that ended, has no fade.
 */
export function nextFadeState(
  text: string,
  blocks: readonly ChatMarkdownBlock[],
  streaming: boolean,
  previous?: ChatMarkdownFadeState
): ChatMarkdownFadeState {
  const tokens = inlineTokens(blocks);
  const visible = tokens.map((token) => token.value).join('');
  const pieces = new Map<ChatMarkdownInline, ChatMarkdownPieces>();
  const still = { text, tokens, visible, fades: [], pieces };
  if (!streaming || !previous || !text.startsWith(previous.text)) return still;

  const now = performance.now();
  // A token that changes type (a label that becomes a link) gets a new element, which would restart
  // a running fade: end the running fades instead.
  const extended =
    visible.startsWith(previous.visible) &&
    previous.tokens.every((token, index) => token.type === tokens[index]?.type);
  const fades = extended ? previous.fades.filter((fade) => now - fade.at < CHAT_MARKDOWN_FADE_MS) : [];
  let start = newTextStart(previous.visible, visible);
  // Never cut a character in two.
  if (/^[\uDC00-\uDFFF]/.test(visible.slice(start, start + 1))) start -= 1;
  if (start < visible.length) fades.push({ start, at: now });
  if (fades.length === 0) return still;

  let from = 0;
  for (const token of tokens) {
    const to = from + token.value.length;
    if (to > fades[0].start) {
      const fading = fades
        .map((fade, index) => ({
          fade,
          text: visible.slice(Math.max(from, fade.start), Math.min(to, fades[index + 1]?.start ?? to)),
        }))
        .filter((piece) => piece.text);
      pieces.set(token, { shown: visible.slice(from, Math.max(from, fades[0].start)), fading });
    }
    from = to;
  }
  return { ...still, fades };
}
