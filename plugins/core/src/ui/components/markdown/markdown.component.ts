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
  type TemplateRef,
} from '@angular/core';
import { AngularEngineKeys, Dynamic, NgxMediaService, generateRandomValue, mergeTheme } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import type { Code, Heading } from 'mdast';
import { nextFadeState, type MarkdownFadeState } from './fade';
import { headingSlug, markdownText, parseMarkdown, type MarkdownImage, type MarkdownNode } from './parse';
import { StreamingMarkdown } from './streaming';
import { harnessMarkdownTheme } from './theme';
import type { IHarnessMarkdownTheme } from './theme';

/**
 * Answers a link the reader activates. Return `true` when the handler took the link, so the browser does not follow
 * its address; `false` leaves the native link.
 */
export type MarkdownLinkHandler = (url: string) => boolean;

/**
 * The one Markdown reader of the harness: it draws CommonMark and GFM through Angular templates only, with no HTML
 * string. Raw HTML of the source is text and a link with an address that is not accepted is only its label.
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-markdown',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './markdown.component.html',
  styleUrl: './markdown.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessMarkdownComponent implements IDecafComponent {
  /** Optional theme override merged over {@link harnessMarkdownTheme}. */
  readonly theme = input<Partial<IHarnessMarkdownTheme>>();
  /** Markdown source text rendered by the component. */
  readonly text = input<string>('');
  /** Blocks already read by {@link parseMarkdown}, drawn in place of `text`. */
  readonly blocks = input<readonly MarkdownNode[] | null>(null);
  /** Whether the source is still streaming; open inline syntax at its end is drawn as if it were closed. */
  readonly streaming = input<boolean>(false);
  /** Draws a code block, in place of the plain one. */
  readonly codeTemplate = input<TemplateRef<{ $implicit: Code }> | null>(null);
  /** Draws an image; without it an image is a link to its address. */
  readonly imageTemplate = input<TemplateRef<{ $implicit: MarkdownImage }> | null>(null);
  /** Asked when a link is activated; `null` keeps every link native. */
  readonly linkHandler = input<MarkdownLinkHandler | null>(null);
  /** Deepest heading element, 1 to 5: a level under it is drawn as this one. */
  readonly headingLevels = input(3);
  /** Whether each heading carries its {@link headingSlug} in `data-slug`. */
  readonly anchors = input(false);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-markdown-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly growing = new StreamingMarkdown();

  /** Effective theme map: default merged with the `theme` override. */
  readonly resolvedTheme = computed<IHarnessMarkdownTheme>(() =>
    mergeTheme<IHarnessMarkdownTheme>(harnessMarkdownTheme, this.theme())
  );
  /** The blocks on screen. */
  readonly drawn = computed<readonly MarkdownNode[]>(
    () => this.blocks() ?? (this.streaming() ? this.growing.update(this.text() ?? '') : parseMarkdown(this.text()))
  );
  /** What fades in: the text added since the update before, while streaming. */
  readonly fade = linkedSignal<{ text: string; blocks: readonly MarkdownNode[]; streaming: boolean }, MarkdownFadeState>({
    source: () => ({ text: this.text() ?? '', blocks: this.drawn(), streaming: this.streaming() }),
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
   * Heading element of a level.
   *
   * @param heading - Heading node.
   * @returns Its level, at most `headingLevels`.
   */
  levelOf(heading: Heading): number {
    return Math.min(heading.depth, this.headingLevels());
  }

  /**
   * Anchor of a heading.
   *
   * @param heading - Heading node.
   * @returns The {@link headingSlug} of its text.
   */
  slugOf(heading: Heading): string {
    return headingSlug(markdownText(heading));
  }

  /**
   * Returns whether an address is external (`http:` or `https:`), opening in a new tab.
   *
   * @param url - Address of a link.
   * @returns `true` for external http(s) links.
   */
  isExternal(url: string): boolean {
    return /^https?:\/\//i.test(url);
  }

  /**
   * Gives a pressed link to the optional {@link linkHandler} and stops the browser when the handler took it.
   *
   * @param event - Click or Enter keydown event of the link.
   * @param url - Link address.
   * @returns Nothing.
   */
  protected handleLinkPress(event: Event, url: string): void {
    if (this.linkHandler()?.(url)) event.preventDefault();
  }
}
