/**
 * @module harness-core/ui/components/harness-file-preview/harness-file-preview.component
 * @description In-harness preview for workspace files.
 * @summary Renders markdown through the reader of the core plugin
 * (`@decaf-ts/harness-core/ui/markdown`), images from an authenticated blob URL and everything else as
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
  DcfIconComponent,
  DcfImageComponent,
  DcfSpinnerComponent,
  DcfTooltipDirective,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessMarkdownComponent, headingSlug, markdownText, parseMarkdown, shareDefinitions, type MarkdownImage, type MarkdownNode } from "@decaf-ts/harness-core/ui/markdown";
import { DcfHarnessMenuComponent, type IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { HARNESS_MERMAID_RENDERER } from "./mermaid-renderer.token";
import { frontMatterFields, jsonlRecords, markdownSegments, splitFrontMatter, type MarkdownSegment } from "./preview-content";
import type { HarnessFilePreviewKind, IHarnessFilePreviewTheme } from "./theme";
import { harnessFilePreviewMarkdownTheme, harnessFilePreviewTheme } from "./theme";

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
 * @summary Renders markdown through the reader of the core plugin (`ngx-decaf-harness-markdown`),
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
    DcfHarnessMarkdownComponent,
    DcfIconComponent,
    DcfHarnessMenuComponent,
    DcfImageComponent,
    DcfSpinnerComponent,
    DcfTooltipDirective,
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
  /** The same slots, as the markdown reader takes them. */
  protected readonly markdownTheme = harnessFilePreviewMarkdownTheme;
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

  /** Leading YAML front matter split from {@link text}, or `null` when there is none. */
  private readonly frontMatterBlock = computed(() => splitFrontMatter(this.text()));
  /**
   * Leading YAML front matter shown above the page: the block and its fields, `undefined` for a
   * non-mapping source shown verbatim, or `null` when there is none or the block is an empty document.
   */
  readonly frontMatter = computed(() => {
    const block = this.frontMatterBlock();
    if (!block) return null;
    const fields = frontMatterFields(block.source);
    if (fields && fields.length === 0) return null;
    return { ...block, fields };
  });
  /** Runs of {@link text}: Markdown already read, and raw HTML kept apart. */
  readonly markdownRuns = computed(() => {
    const segments = markdownSegments(this.frontMatterBlock()?.body ?? this.text());
    // A reference may be before a run of raw HTML and its definition after it.
    const shared = shareDefinitions(segments.map((segment) => (segment.html === undefined ? segment.markdown : "")));
    return segments
      .map((segment, index): MarkdownSegment => (segment.html === undefined ? { markdown: shared[index] } : segment))
      .map((segment): { html: string; blocks?: undefined } | { blocks: MarkdownNode[]; html?: undefined } =>
        segment.html !== undefined ? { html: segment.html } : { blocks: parseMarkdown(segment.markdown) }
      );
  });
  /** Headings offered by the navigation drop-down, any level, in document order. */
  readonly headings = computed(() =>
    this.markdownRuns().flatMap(({ blocks = [] }) =>
      blocks.flatMap((block) => {
        if (block.type !== "heading") return [];
        const title = markdownText(block);
        return [{ level: block.depth, title, slug: headingSlug(title) }];
      })
    )
  );
  /** Navigation rows: one per heading, indented by its level. */
  protected readonly navItems = computed<IHarnessMenuItem[]>(() =>
    this.headings().map((heading, index) => ({
      id: `heading-${index}`,
      label: heading.title,
      literal: true,
      indent: Math.max(0, heading.level - 1),
    }))
  );
  /** Whether the navigation drop-down is open. */
  protected readonly navOpen = signal(false);
  /** Trigger the navigation drop-down is anchored to. */
  protected readonly navAnchor = signal<HTMLElement | null>(null);
  /** Id of the navigation menu box. */
  protected readonly navUid = computed(() => `${this.uid()}-nav`);
  /** First block of the page when it is a level-1 heading: the document title. */
  protected readonly titleBlock = computed<MarkdownNode | null>(() => {
    const block = this.markdownRuns()[0]?.blocks?.[0];
    return block?.type === "heading" && block.depth === 1 ? block : null;
  });
  /** Markdown runs below the title: the rest of the first run and the following ones. */
  protected readonly restRuns = computed<
    readonly ({ html: string; blocks?: undefined } | { blocks: MarkdownNode[]; html?: undefined })[]
  >(() => {
    const runs = this.markdownRuns();
    const first = runs[0];
    const title = this.titleBlock();
    if (!title || !first?.blocks) return runs;
    const blocks = first.blocks.slice(1);
    return blocks.length ? [{ blocks }, ...runs.slice(1)] : runs.slice(1);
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
      const sources = this.markdownSources();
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

  /** Every relative image source of the text, in Markdown and in raw HTML. */
  private markdownSources(): string[] {
    const found = new Set<string>();
    const walk = (node: MarkdownNode): void => {
      if (node.type === "image") found.add(node.url);
      if ("children" in node) node.children.forEach(walk);
    };
    for (const { html, blocks = [] } of this.markdownRuns()) {
      blocks.forEach(walk);
      for (const match of (html ?? "").matchAll(/<img\b[^>]*?\ssrc=["']([^"']+)["']/gi)) found.add(match[1]);
    }
    return [...found].filter((source) => !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(source));
  }

  /** Address to draw an image from, or `null` while a relative one is not loaded. */
  imageSource({ url: source }: MarkdownImage): string | null {
    return /^https?:\/\//i.test(source) ? source : (this.images()[source] ?? null);
  }

  /** A raw HTML run with its relative images pointed at the loaded copies; Angular sanitizes it. */
  htmlOf(html: string): string {
    const images = this.images();
    return html.replace(
      /(<img\b[^>]*?\ssrc=)(["'])([^"']+)\2/gi,
      (whole, head: string, quote: string, source: string) =>
        images[source] ? `${head}${quote}${images[source]}${quote}` : whole
    );
  }

  /** Opens or closes the navigation drop-down under the button that was pressed. */
  protected toggleNav(event: Event): void {
    const anchor = event.currentTarget as HTMLElement | null;
    const next = !this.navOpen();
    this.navAnchor.set(anchor);
    this.navOpen.set(next);
  }

  /** Scrolls to the heading chosen in the navigation drop-down. */
  protected chooseHeading(item: IHarnessMenuItem): void {
    this.navOpen.set(false);
    const index = Number(item.id.replace("heading-", ""));
    const heading = this.headings()[index];
    if (heading) this.scrollToHeading(heading.slug);
  }

  /** Puts a heading on screen. */
  scrollToHeading(slug: string): void {
    const heading = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>("[data-slug]")).find(
      (node) => node.getAttribute("data-slug") === slug
    );
    heading?.scrollIntoView({ block: "start", behavior: "smooth" });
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
}
