import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  untracked,
} from '@angular/core';
import { AngularEngineKeys, Dynamic, NgxMediaService, generateRandomValue, mergeTheme } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import {
  parseChatMarkdown,
  type ChatMarkdownBlock,
  type ChatMarkdownCodeBlock,
  type ChatMarkdownHeadingBlock,
  type ChatMarkdownInline,
  type ChatMarkdownListBlock,
  type ChatMarkdownParagraphBlock,
  type ChatMarkdownQuoteBlock,
  type ChatMarkdownTableBlock,
} from '../../../shared/markdown';
import { DcfHarnessChatCodeBlockComponent } from '../code-block/code-block.component';
import type { IChatCodeBlockTheme } from '../code-block/theme';
import { nextFadeState, type ChatMarkdownFadeState } from './fade';
import { chatMarkdownTheme } from './theme';
import type { IChatMarkdownTheme } from './theme';

/**
 * Renders assistant markdown through Angular templates only (no raw HTML injection): paragraphs,
 * headings, fenced code blocks, quotes, nested lists, GFM tables, horizontal rules and
 * inline code, emphasis and safe links.
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-markdown',
  standalone: true,
  imports: [CommonModule, DcfHarnessChatCodeBlockComponent],
  templateUrl: './markdown.component.html',
  styleUrl: './markdown.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatMarkdownComponent implements IDecafComponent {
  /** Optional theme override merged over {@link chatMarkdownTheme}. */
  readonly theme = input<Partial<IChatMarkdownTheme>>();
  /** Optional code-block theme override forwarded to each fenced code block. */
  readonly codeBlockTheme = input<Partial<IChatCodeBlockTheme>>();
  /** Markdown source text rendered by the component. */
  readonly text = input<string>('');
  /** Whether the source is still streaming; open inline syntax at its end is drawn as if it were closed. */
  readonly streaming = input<boolean>(false);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-chat-markdown-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Effective theme map: default merged with the `theme` override. */
  readonly resolvedTheme = computed<IChatMarkdownTheme>(() =>
    mergeTheme<IChatMarkdownTheme>(chatMarkdownTheme, this.theme())
  );
  /** Parsed blocks for the current source text. */
  readonly blocks = computed(() => parseChatMarkdown(this.text(), this.streaming()));
  /** What fades in: the text added since the update before, while streaming. */
  readonly fade = linkedSignal<
    { text: string; blocks: ChatMarkdownBlock[]; streaming: boolean },
    ChatMarkdownFadeState
  >({
    source: () => ({ text: this.text(), blocks: this.blocks(), streaming: this.streaming() }),
    computation: ({ text, blocks, streaming }, previous) =>
      nextFadeState(text, blocks, streaming, previous?.value),
  }).asReadonly();
  /** Root classes joined with caller classes. */
  readonly elementClass = computed(
    () => `${this.resolvedTheme().root} ${this.className()}`.trim()
  );

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
  }

  /**
   * Narrows a block for the template's paragraph branch.
   *
   * @param block - Block from {@link blocks}.
   * @returns The paragraph-shaped block.
   */
  asParagraph(block: ChatMarkdownBlock): ChatMarkdownParagraphBlock {
    return block as ChatMarkdownParagraphBlock;
  }

  /**
   * Narrows a block for the template's heading branch.
   *
   * @param block - Block from {@link blocks}.
   * @returns The heading-shaped block.
   */
  asHeading(block: ChatMarkdownBlock): ChatMarkdownHeadingBlock {
    return block as ChatMarkdownHeadingBlock;
  }

  /**
   * Narrows a block for the template's code branch.
   *
   * @param block - Block from {@link blocks}.
   * @returns The code-shaped block.
   */
  asCode(block: ChatMarkdownBlock): ChatMarkdownCodeBlock {
    return block as ChatMarkdownCodeBlock;
  }

  /**
   * Narrows a block for the template's quote branch.
   *
   * @param block - Block from {@link blocks}.
   * @returns The quote-shaped block.
   */
  asQuote(block: ChatMarkdownBlock): ChatMarkdownQuoteBlock {
    return block as ChatMarkdownQuoteBlock;
  }

  /**
   * Narrows a block for the template's list branch.
   *
   * @param block - Block from {@link blocks}.
   * @returns The list-shaped block.
   */
  asList(block: ChatMarkdownBlock): ChatMarkdownListBlock {
    return block as ChatMarkdownListBlock;
  }

  /**
   * Narrows a block for the template's table branch.
   *
   * @param block - Block from {@link blocks}.
   * @returns The table-shaped block.
   */
  asTable(block: ChatMarkdownBlock): ChatMarkdownTableBlock {
    return block as ChatMarkdownTableBlock;
  }

  /**
   * Returns the link target of an inline token, or an empty string for non-link tokens.
   *
   * @param token - Inline token.
   * @returns The safe href for a link token, otherwise `''`.
   */
  inlineHref(token: ChatMarkdownInline): string {
    return token.type === 'link' ? token.href : '';
  }

  /**
   * Returns whether a link target is external (`http:` or `https:`), opening in a new tab.
   *
   * @param token - Inline token.
   * @returns `true` for external http(s) links.
   */
  isExternalLink(token: ChatMarkdownInline): boolean {
    return token.type === 'link' && /^https?:\/\//i.test(token.href);
  }

  /** Tracks inline tokens by position. */
  trackToken(index: number): number {
    return index;
  }
}
