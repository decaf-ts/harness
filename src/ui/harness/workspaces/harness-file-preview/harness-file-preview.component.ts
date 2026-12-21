/**
 * @module harness-ui/workspaces/harness-file-preview/harness-file-preview.component
 * @description In-harness preview for workspace files.
 * @summary Renders markdown through the shared `parseChatMarkdown` block model from
 * `@harness/agent`, images from an authenticated blob URL and everything else as
 * preformatted text, through an external template and the `harnessFilePreviewTheme` slots.
 */
import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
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
} from "@harness/agent";
import type {
  ChatMarkdownBlock,
  ChatMarkdownCodeBlock,
  ChatMarkdownHeadingBlock,
  ChatMarkdownInline,
  ChatMarkdownListBlock,
  ChatMarkdownParagraphBlock,
  ChatMarkdownQuoteBlock,
  ChatMarkdownTableBlock,
} from "@harness/agent";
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
 * @summary Renders markdown through the shared `parseChatMarkdown` block model (`@harness/agent`)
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
    DcfImageComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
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

  /** Markdown blocks derived from {@link text} through the shared `parseChatMarkdown` parser. */
  readonly markdownBlocks = computed(() => parseChatMarkdown(this.text()));

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  constructor() {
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
