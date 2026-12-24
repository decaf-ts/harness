/**
 * @module harness-ui/workspaces/harness-file-preview/harness-file-preview.component
 * @description In-harness preview for workspace files.
 * @summary Renders markdown through the shared `parseChatMarkdown` block model from
 * `@decaf-ts/harness-chat/shared`, images from an authenticated blob URL and everything else as
 * preformatted text, through an external template and the `harnessFilePreviewTheme` slots.
 * Markdown also shows local images, safe raw HTML, Mermaid blocks and a contents list;
 * `lines` and `jsonl` show a large text by numbered lines or records.
 */
import { NgComponentOutlet, NgStyle, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  type Type,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfImageComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  isSafeMarkdownHref,
  parseChatMarkdown,
  tokenizeChatMarkdownInline,
} from "@decaf-ts/harness-chat/shared";
import type {
  ChatMarkdownBlock,
  ChatMarkdownCodeBlock,
  ChatMarkdownHeadingBlock,
  ChatMarkdownInline,
  ChatMarkdownListBlock,
  ChatMarkdownParagraphBlock,
  ChatMarkdownQuoteBlock,
  ChatMarkdownTableBlock,
} from "@decaf-ts/harness-chat/shared";
import { HARNESS_MERMAID_RENDERER } from "./mermaid-renderer.token";
import { headingSlug, jsonlRecords, markdownSegments, withImages } from "./preview-content";
import type { HarnessFilePreviewKind, IHarnessFilePreviewTheme } from "./theme";
import { harnessFilePreviewTheme } from "./theme";

/**
 * @description Lowercase extensions rendered with the markdown viewer.
 * @summary Includes `md`, `markdown`, and `mdx`.
 * @const {Set<string>} MARKDOWN_EXTENSIONS
 * @category Harness UI
 */
const MARKDOWN_EXTENSIONS = new Set(["md", "markdown", "mdx"]);
/**
 * @description Lowercase extensions rendered as inline images.
 * @summary Covers common raster formats (`png`, `jpg`, `jpeg`, `gif`, `webp`, `bmp`, `ico`,
 * `avif`); vector `svg` is rendered as preformatted code.
 * @const {Set<string>} IMAGE_EXTENSIONS
 * @category Harness UI
 */
const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "ico",
  "avif",
]);
/**
 * @description Lowercase extensions rendered as preformatted code.
 * @summary Covers common source, config, markup, and script extensions.
 * @const {Set<string>} CODE_EXTENSIONS
 * @category Harness UI
 */
const CODE_EXTENSIONS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "json",
  "jsonc",
  "html",
  "htm",
  "css",
  "scss",
  "sass",
  "less",
  "xml",
  "svg",
  "yml",
  "yaml",
  "toml",
  "ini",
  "sh",
  "bash",
  "zsh",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "c",
  "cc",
  "cpp",
  "h",
  "hpp",
  "cs",
  "php",
  "swift",
  "sql",
  "graphql",
  "gql",
  "vue",
  "svelte",
  "dockerfile",
  "makefile",
]);
/**
 * @description Case-insensitive basenames treated as code files.
 * @summary Matches extensionless build and dependency manifests such as `Dockerfile` and
 * `Makefile`.
 * @const {Set<string>} CODE_BASENAMES
 * @category Harness UI
 */
const CODE_BASENAMES = new Set([
  "dockerfile",
  "makefile",
  "gemfile",
  "rakefile",
]);

/**
 * @description Extract the lowercase extension or code basename from a path.
 * @summary Ignores query/hash suffixes, handles dotfiles such as `.bashrc`, and maps known
 * extensionless basenames (`dockerfile`, `makefile`, and others) to their lowercase basename.
 * @param {string} path - the workspace-relative file path.
 * @returns {string} the normalized extension or basename token.
 * @function extensionOf
 * @category Harness UI
 */
function extensionOf(path: string): string {
  const cleaned = (path ?? "").split(/[?#]/)[0];
  const name = cleaned.split(/[/\\]/).pop() ?? "";
  const lower = name.toLowerCase();
  if (CODE_BASENAMES.has(lower)) return lower;
  if (lower.startsWith(".") && !lower.slice(1).includes(".")) {
    return lower.slice(1);
  }
  const dot = lower.lastIndexOf(".");
  return dot >= 0 ? lower.slice(dot + 1) : "";
}

/**
 * @description Classify a workspace path into a preview rendering mode.
 * @summary Uses {@link extensionOf} and the markdown, image, and code extension sets; unknown
 * extensions fall back to `"text"`.
 * @param {string} path - the workspace-relative file path.
 * @returns {HarnessFilePreviewKind} the rendering mode for the file.
 * @function filePreviewKind
 * @category Harness UI
 */
export function filePreviewKind(path: string): HarnessFilePreviewKind {
  const extension = extensionOf(path);
  if (MARKDOWN_EXTENSIONS.has(extension)) return "markdown";
  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  if (CODE_EXTENSIONS.has(extension)) return "code";
  return "text";
}

/**
 * @description In-harness preview for workspace files
 * (`ngx-decaf-harness-file-preview`).
 * @summary Renders markdown through the shared `parseChatMarkdown` block model (`@decaf-ts/harness-chat/shared`)
 * — headings, paragraphs, nested lists, tables, quotes, fenced code and horizontal rules —
 * images from an authenticated blob URL, and everything else as preformatted text. It is a
 * pure presentational component: the host supplies the path, preview kind, text, and optional
 * image URL. Every visual class comes from {@link harnessFilePreviewTheme}; the host palette
 * follows {@link NgxMediaService}.
 * @class HarnessFilePreviewComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-file-preview",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfImageComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgComponentOutlet,
    NgStyle,
    NgTemplateOutlet,
  ],
  templateUrl: "./harness-file-preview.component.html",
  styleUrl: "./harness-file-preview.component.scss",
})
export class HarnessFilePreviewComponent implements IDecafComponent {
  /** Theme slots of the file preview. */
  readonly theme: IHarnessFilePreviewTheme = harnessFilePreviewTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  private readonly loadMermaid = inject(HARNESS_MERMAID_RENDERER, { optional: true });
  /** Component of {@link HARNESS_MERMAID_RENDERER}, `null` until one is loaded. */
  readonly mermaid = signal<Type<unknown> | null>(null);
  private mermaidRequested = false;

  /** Workspace-relative path of the file being previewed. */
  readonly path = input<string>("");
  /** Rendering mode chosen by {@link filePreviewKind}. */
  readonly kind = input<HarnessFilePreviewKind>("text");
  /** Text content for markdown, code, and plain-text previews. */
  readonly text = input<string>("");
  /** Object URL for an image preview, or `null` while loading. */
  readonly imageUrl = input<string | null>(null);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-file-preview-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Loads a relative image of a Markdown file; without it such images stay unloaded. */
  readonly resolveImage = input<((src: string) => Promise<string | null>) | null>(null);
  /** A link to another file was activated: its href as written. */
  readonly linkOpened = output<string>();
  /** The reader is near the end of the text. */
  readonly endReached = output<void>();

  /** Markdown blocks of {@link text}, raw HTML runs kept apart. */
  readonly markdownBlocks = computed(() =>
    markdownSegments(this.text()).flatMap(
      (segment): (ChatMarkdownBlock | { type: "html"; html: string })[] =>
        segment.html !== undefined
          ? [{ type: "html", html: segment.html }]
          : parseChatMarkdown(segment.markdown)
    )
  );
  /** Headings offered as contents, from three up. */
  readonly headings = computed(() => {
    const found = this.markdownBlocks().flatMap((block) => {
      if (block.type !== "heading") return [];
      const title = block.inline.map((token) => token.value).join("");
      return [{ level: block.level, title, slug: headingSlug(title) }];
    });
    return found.length >= 3 ? found : [];
  });
  /** Lines of a large text. */
  readonly lines = computed(() => {
    const lines = this.text().split("\n");
    if (lines.at(-1) === "") lines.pop();
    return lines;
  });
  /** One record per line of a JSON Lines file. */
  readonly records = computed(() => jsonlRecords(this.text()));
  /** Open nodes of the record trees. */
  private readonly openNodes = signal<ReadonlySet<string>>(new Set());
  /** Loaded relative images, by the source as written. */
  private readonly images = signal<Readonly<Record<string, string>>>({});
  private readonly requested = new Set<string>();

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  constructor() {
    effect(() => {
      if (this.mermaidRequested || !this.loadMermaid || this.kind() !== "markdown") return;
      if (!/(```|~~~)\s*mermaid/.test(this.text())) return;
      this.mermaidRequested = true;
      void this.loadMermaid().then(
        (component) => this.mermaid.set(component),
        () => undefined
      );
    });
    effect(() => {
      const resolve = this.resolveImage();
      if (!resolve || this.kind() !== "markdown") return;
      const sources = this.markdownSources(this.markdownBlocks());
      untracked(() => {
        for (const source of sources) {
          if (this.requested.has(source)) continue;
          this.requested.add(source);
          void resolve(source)
            .then((url) => url && this.images.update((all) => ({ ...all, [source]: url })))
            .catch(() => undefined);
        }
      });
    });
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
  }

  /** Every relative image source of the blocks, in Markdown and in raw HTML. */
  private markdownSources(blocks: readonly unknown[]): string[] {
    const found = new Set<string>();
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) {
        for (const token of withImages(value as ChatMarkdownInline[])) {
          if ((token as { image?: boolean }).image) found.add((token as { href: string }).href);
        }
        value.forEach(walk);
      } else if (value && typeof value === "object") {
        const block = value as { type?: string; html?: string };
        if (block.type === "html") {
          for (const match of (block.html ?? "").matchAll(/<img\b[^>]*?\ssrc=["']([^"']+)["']/gi)) {
            found.add(match[1]);
          }
        } else Object.values(value).forEach(walk);
      }
    };
    blocks.forEach(walk);
    return [...found].filter((source) => !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(source));
  }

  /** Inline tokens with `![alt](src)` turned into images. */
  tokens(tokens: ChatMarkdownInline[]): ReturnType<typeof withImages> {
    return withImages(tokens);
  }

  /** Address to draw an image from, or `null` while a relative one is not loaded. */
  imageSource(source: string): string | null {
    return /^https?:\/\//i.test(source) ? source : (this.images()[source] ?? null);
  }

  /** A raw HTML run with its relative images pointed at the loaded copies; Angular sanitizes it. */
  htmlOf(block: { html: string }): string {
    const images = this.images();
    return block.html.replace(
      /(<img\b[^>]*?\ssrc=)(["'])([^"']+)\2/gi,
      (whole, head: string, quote: string, source: string) =>
        images[source] ? `${head}${quote}${images[source]}${quote}` : whole
    );
  }

  /** Heading anchor of a title. */
  slugOf(tokens: ChatMarkdownInline[]): string {
    return headingSlug(tokens.map((token) => token.value).join(""));
  }

  /**
   * Indentation of a contents entry for a heading level.
   * @param {number} level - heading level (1 to 6).
   * @returns {string} padding-inline-start value.
   */
  tocIndent(level: number): string {
    return `${Math.max(0.5, level - 0.5)}rem`;
  }

  /** Puts a heading on screen. */
  scrollToHeading(slug: string): void {
    this.host.nativeElement
      .querySelector(`[data-slug="${CSS.escape(slug)}"]`)
      ?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  /**
   * Links of a Markdown page never navigate the application: a fragment scrolls, a web or mail
   * address opens outside and any other one is handed to the host.
   */
  handleLink(event: Event): void {
    const link = (event.target as HTMLElement).closest("a");
    const href = link?.getAttribute("href");
    if (!href) return;
    event.preventDefault();
    if (href.startsWith("#")) this.scrollToHeading(href.slice(1));
    else if (/^(https?:|mailto:)/i.test(href)) window.open(href, "_blank", "noopener,noreferrer");
    else this.linkOpened.emit(href);
  }

  /** Reports the end of the text once it is near. */
  handleScroll(event: Event): void {
    const box = event.target as HTMLElement;
    if (box.scrollHeight - box.scrollTop - box.clientHeight < 320) this.endReached.emit();
  }

  /** Whether a node of a record tree is open. */
  isOpen(node: string): boolean {
    return this.openNodes().has(node);
  }

  /** Follows a `<details>` of a record tree, so only open branches are built. */
  handleNode(node: string, event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    if (open === this.isOpen(node)) return;
    this.openNodes.update((all) => {
      const next = new Set(all);
      if (open) next.add(node);
      else next.delete(node);
      return next;
    });
  }

  /** Entries of an object or array of a record. */
  entriesOf(value: unknown): [string, unknown][] {
    return Object.entries(value as Record<string, unknown>);
  }

  /** Whether a value opens as a branch. */
  isBranch(value: unknown): boolean {
    return typeof value === "object" && value !== null;
  }

  /** A leaf as JSON, or the size of a branch. */
  shown(value: unknown): string {
    if (Array.isArray(value)) return `[${value.length}]`;
    if (this.isBranch(value)) return "{…}";
    return JSON.stringify(value);
  }

  /**
   * @description Narrows a block for the template's paragraph branch.
   * @param {ChatMarkdownBlock} block - block from {@link markdownBlocks}.
   * @returns {ChatMarkdownParagraphBlock} the paragraph-shaped block.
   * @method
   */
  asParagraph(block: ChatMarkdownBlock): ChatMarkdownParagraphBlock {
    return block as ChatMarkdownParagraphBlock;
  }

  /**
   * @description Narrows a block for the template's heading branch.
   * @param {ChatMarkdownBlock} block - block from {@link markdownBlocks}.
   * @returns {ChatMarkdownHeadingBlock} the heading-shaped block.
   * @method
   */
  asHeading(block: ChatMarkdownBlock): ChatMarkdownHeadingBlock {
    return block as ChatMarkdownHeadingBlock;
  }

  /**
   * @description Narrows a block for the template's code branch.
   * @param {ChatMarkdownBlock} block - block from {@link markdownBlocks}.
   * @returns {ChatMarkdownCodeBlock} the code-shaped block.
   * @method
   */
  asCode(block: ChatMarkdownBlock): ChatMarkdownCodeBlock {
    return block as ChatMarkdownCodeBlock;
  }

  /**
   * @description Narrows a block for the template's quote branch.
   * @param {ChatMarkdownBlock} block - block from {@link markdownBlocks}.
   * @returns {ChatMarkdownQuoteBlock} the quote-shaped block.
   * @method
   */
  asQuote(block: ChatMarkdownBlock): ChatMarkdownQuoteBlock {
    return block as ChatMarkdownQuoteBlock;
  }

  /**
   * @description Narrows a block for the template's list branch.
   * @param {ChatMarkdownBlock} block - block from {@link markdownBlocks}.
   * @returns {ChatMarkdownListBlock} the list-shaped block.
   * @method
   */
  asList(block: ChatMarkdownBlock): ChatMarkdownListBlock {
    return block as ChatMarkdownListBlock;
  }

  /**
   * @description Narrows a block for the template's table branch.
   * @param {ChatMarkdownBlock} block - block from {@link markdownBlocks}.
   * @returns {ChatMarkdownTableBlock} the table-shaped block.
   * @method
   */
  asTable(block: ChatMarkdownBlock): ChatMarkdownTableBlock {
    return block as ChatMarkdownTableBlock;
  }

  /**
   * @description Resolve the href of an inline link token.
   * @summary Returns the target only for link tokens that pass the shared
   * {@link isSafeMarkdownHref} policy; unsafe links render as plain text.
   * @param {ChatMarkdownInline} token - inline token to resolve.
   * @returns {string | null} the safe href, or `null` when the token is not a safe link.
   * @method
   */
  linkHref(token: ChatMarkdownInline): string | null {
    return token.type === "link" && isSafeMarkdownHref(token.href)
      ? token.href
      : null;
  }

  /**
   * @description Check whether an inline link token points to an external HTTP(S) target.
   * @summary External links render with `target="_blank"` and `rel="noopener noreferrer"`.
   * @param {ChatMarkdownInline} token - inline token to inspect.
   * @returns {boolean} `true` when the token is a link to an `http(s)://` target.
   * @method
   */
  isExternalLink(token: ChatMarkdownInline): boolean {
    return token.type === "link" && /^https?:\/\//i.test(token.href);
  }

  /**
   * @description Tokenize one line of inline markdown for template rendering.
   * @summary Delegates to the shared `tokenizeChatMarkdownInline` helper.
   * @param {string} text - the inline markdown text.
   * @returns {ChatMarkdownInline[]} the ordered inline tokens.
   * @method
   */
  inline(text: string): ChatMarkdownInline[] {
    return tokenizeChatMarkdownInline(text);
  }
}
