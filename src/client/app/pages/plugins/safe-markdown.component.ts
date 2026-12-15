import { NgTemplateOutlet } from "@angular/common";
import { Component, Input, OnChanges, SimpleChanges } from "@angular/core";

/**
 * @description Block kinds emitted by the markdown parser.
 * @typedef {("heading"|"paragraph"|"list"|"code"|"quote"|"hr")} BlockType
 * @category Client
 */
type BlockType =
  | "heading"
  | "paragraph"
  | "list"
  | "code"
  | "quote"
  | "hr";

/**
 * @description One parsed markdown block rendered by the component template.
 * @interface MarkdownBlock
 * @category Client
 */
interface MarkdownBlock {
  readonly type: BlockType;
  readonly level?: number;
  readonly text?: string;
  readonly lang?: string;
  readonly ordered?: boolean;
  readonly items?: readonly string[];
}

/**
 * @description Inline token kinds produced by the inline tokenizer.
 * @typedef {("text"|"code"|"strong"|"em"|"link")} InlineType
 * @category Client
 */
type InlineType = "text" | "code" | "strong" | "em" | "link";

/**
 * @description One parsed inline token rendered inside a markdown block.
 * @interface InlineToken
 * @category Client
 */
interface InlineToken {
  readonly type: InlineType;
  readonly value: string;
  readonly href?: string;
}

/**
 * @description Allowed scheme and path prefix for rendered markdown links.
 * @summary Rejects active schemes and protocol-relative or backslash-leading
 * targets; permits http(s), mailto, fragments, root-relative paths (single
 * slash), and `./` or `../` relative paths.
 * @const {RegExp} SAFE_SCHEME
 * @category Client
 */
const SAFE_SCHEME = /^(https?:\/\/[^/\\]|mailto:|#|\/(?![/\\])|\.{1,2}\/)/i;

/**
 * @description Check whether a markdown link target is safe to render.
 * @summary Trims the target and tests it against {@link SAFE_SCHEME}.
 * @param {string} href - the raw link target.
 * @returns {boolean} `true` when the target may be rendered as an anchor.
 * @function isSafeHref
 * @category Client
 */
function isSafeHref(href: string): boolean {
  return SAFE_SCHEME.test(href.trim());
}

/**
 * @description Tokenize one line of inline markdown.
 * @summary Recognizes inline code, safe links, bold, and emphasis; unsafe
 * links stay as literal text.
 * @param {string} text - the inline markdown text.
 * @param {boolean} [bold=false] - suppresses link parsing while nested in bold.
 * @returns {InlineToken[]} the ordered inline tokens.
 * @function tokenizeInline
 * @category Client
 */
function tokenizeInline(text: string, bold = false): InlineToken[] {
  const tokens: InlineToken[] = [];
  let buffer = "";
  const flush = (): void => {
    if (buffer.length > 0) {
      tokens.push({ type: "text", value: buffer });
      buffer = "";
    }
  };
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "`") {
      const end = text.indexOf("`", index + 1);
      if (end > index) {
        flush();
        tokens.push({ type: "code", value: text.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }
    if (char === "[" && !bold) {
      const close = text.indexOf("]", index + 1);
      const open = close >= 0 ? text.indexOf("(", close + 1) : -1;
      const end = open >= 0 ? text.indexOf(")", open + 1) : -1;
      if (close > index && open === close + 1 && end > open) {
        const label = text.slice(index + 1, close);
        const href = text.slice(open + 1, end);
        if (isSafeHref(href)) {
          flush();
          tokens.push({ type: "link", value: label, href: href.trim() });
          index = end + 1;
          continue;
        }
      }
    }
    if (char === "*" && text[index + 1] === "*") {
      const end = text.indexOf("**", index + 2);
      if (end > index + 1) {
        flush();
        tokens.push({
          type: "strong",
          value: text.slice(index + 2, end),
        });
        index = end + 2;
        continue;
      }
    }
    if (char === "*" || char === "_") {
      const end = text.indexOf(char, index + 1);
      if (end > index + 1) {
        flush();
        tokens.push({ type: "em", value: text.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }
    buffer += char;
    index += 1;
  }
  flush();
  return tokens;
}

/**
 * @description Renders a safe subset of Markdown without trusting raw HTML
 * @summary Supports ATX headings, paragraphs, ordered and unordered lists,
 * fenced code blocks, blockquotes, horizontal rules, and inline code/strong/
 * emphasis/links. Every block is emitted through Angular interpolation, so raw
 * HTML in the source is escaped rather than executed; only `http`, `https`,
 * `mailto`, root-relative, fragment, and relative link targets are rendered as
 * links. Protocol-relative (`//...`) and backslash-leading links are rejected
 * by the link sanitizer. Plugin READMEs are untrusted package content, so this
 * is the only renderer the detail page uses.
 * @class SafeMarkdownComponent
 * @category Client
 */
@Component({
  selector: "ngx-safe-markdown",
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    <div class="safe-markdown">
      @for (block of blocks; track $index) {
        @switch (block.type) {
          @case ("heading") {
            @switch (block.level) {
              @case (1) {
                <h1>{{ block.text }}</h1>
              }
              @case (2) {
                <h2>{{ block.text }}</h2>
              }
              @case (3) {
                <h3>{{ block.text }}</h3>
              }
              @case (4) {
                <h4>{{ block.text }}</h4>
              }
              @default {
                <h5>{{ block.text }}</h5>
              }
            }
          }
          @case ("code") {
            <pre><code [attr.data-lang]="block.lang ?? ''">{{ block.text }}</code></pre>
          }
          @case ("list") {
            @if (block.ordered) {
              <ol>
                @for (item of block.items ?? []; track $index) {
                  <li>@for (token of inline(item); track $index) {
                    <ng-container [ngTemplateOutlet]="tokenTpl" [ngTemplateOutletContext]="{ $implicit: token }" />
                  }</li>
                }
              </ol>
            } @else {
              <ul>
                @for (item of block.items ?? []; track $index) {
                  <li>@for (token of inline(item); track $index) {
                    <ng-container [ngTemplateOutlet]="tokenTpl" [ngTemplateOutletContext]="{ $implicit: token }" />
                  }</li>
                }
              </ul>
            }
          }
          @case ("quote") {
            <blockquote>@for (token of inline(block.text ?? ''); track $index) {
              <ng-container [ngTemplateOutlet]="tokenTpl" [ngTemplateOutletContext]="{ $implicit: token }" />
            }</blockquote>
          }
          @case ("hr") {
            <hr />
          }
          @default {
            <p>@for (token of inline(block.text ?? ''); track $index) {
              <ng-container [ngTemplateOutlet]="tokenTpl" [ngTemplateOutletContext]="{ $implicit: token }" />
            }</p>
          }
        }
      }
    </div>

    <ng-template #tokenTpl let-token>
      @switch (token.type) {
        @case ("code") {
          <code>{{ token.value }}</code>
        }
        @case ("strong") {
          <strong>{{ token.value }}</strong>
        }
        @case ("em") {
          <em>{{ token.value }}</em>
        }
        @case ("link") {
          <a [href]="token.href" target="_blank" rel="noopener noreferrer">{{ token.value }}</a>
        }
        @default {
          {{ token.value }}
        }
      }
    </ng-template>
  `,
  styles: [
    `
      .safe-markdown {
        font-size: 0.875rem;
        line-height: 1.6;
        color: var(--dsw-alias-label-primary, #1f2937);
        overflow-wrap: anywhere;
      }
      .safe-markdown h1,
      .safe-markdown h2,
      .safe-markdown h3,
      .safe-markdown h4,
      .safe-markdown h5 {
        margin: 1em 0 0.5em;
        line-height: 1.3;
      }
      .safe-markdown h1 { font-size: 1.35rem; }
      .safe-markdown h2 { font-size: 1.2rem; }
      .safe-markdown h3 { font-size: 1.05rem; }
      .safe-markdown p { margin: 0.5em 0; }
      .safe-markdown ul,
      .safe-markdown ol { margin: 0.5em 0; padding-inline-start: 1.4em; }
      .safe-markdown code {
        font-family: var(--dcf-alias-font-mono);
        font-size: 0.85em;
        padding: 0.1em 0.35em;
        border-radius: 4px;
        background: var(--dcf-alias-code-bg);
      }
      .safe-markdown pre {
        overflow-x: auto;
        padding: 0.75rem;
        border-radius: 8px;
        background: var(--dcf-alias-code-bg);
      }
      .safe-markdown pre code { padding: 0; background: transparent; }
      .safe-markdown blockquote {
        margin: 0.75em 0;
        padding-inline-start: 0.85em;
        border-inline-start: 3px solid var(--dcf-alias-border-default);
        color: var(--dcf-alias-text-secondary);
      }
      .safe-markdown hr {
        border: 0;
        border-top: 1px solid var(--dcf-alias-border-default);
        margin: 1em 0;
      }
      .safe-markdown a {
        color: var(--dsw-alias-link);
        text-decoration: underline;
      }
    `,
  ],
})
export class SafeMarkdownComponent implements OnChanges {
  @Input() source = "";

  blocks: MarkdownBlock[] = [];

  /**
   * @description Re-parse the markdown source whenever it changes
   * @param {SimpleChanges} changes - the Angular input changes.
   * @return {void}
   * @method
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes["source"]) {
      this.blocks = parseMarkdown(this.source ?? "");
    }
  }

  /**
   * @description Tokenize the inline markdown (code, links, strong, emphasis)
   * @param {string} text - the inline text to tokenize.
   * @return {InlineToken[]} the inline tokens for template rendering.
   * @method
   */
  inline(text: string): InlineToken[] {
    return tokenizeInline(text);
  }
}

/**
 * @description Parse markdown source into the component's block model.
 * @summary Supports ATX headings, paragraphs, lists, fenced code, block
 * quotes, and horizontal rules. It is a small subset and never interprets raw
 * HTML.
 * @param {string} source - the markdown source text.
 * @returns {MarkdownBlock[]} parsed blocks in document order.
 * @function parseMarkdown
 * @category Client
 */
function parseMarkdown(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  const paragraph: string[] = [];

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    blocks.push({ type: "paragraph", text: paragraph.join(" ").trim() });
    paragraph.length = 0;
  };

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    const fence = /^```(.*)$/.exec(trimmed);
    if (fence) {
      flushParagraph();
      const lang = fence[1].trim() || undefined;
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !/^```/.test(lines[index].trim())) {
        body.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push({
        type: "code",
        text: body.join("\n"),
        ...(lang ? { lang } : {}),
      });
      continue;
    }

    if (trimmed === "") {
      flushParagraph();
      index += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ type: "hr" });
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      blocks.push({
        type: "heading",
        level: heading[1].length,
        text: heading[2].trim(),
      });
      index += 1;
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      flushParagraph();
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quote.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push({ type: "quote", text: quote.join(" ").trim() });
      continue;
    }

    const ordered = /^\d+\.\s+/.test(trimmed);
    const unordered = /^[-*+]\s+/.test(trimmed);
    if (ordered || unordered) {
      flushParagraph();
      const items: string[] = [];
      const matcher = ordered ? /^\d+\.\s+/ : /^[-*+]\s+/;
      while (index < lines.length) {
        const current = lines[index].trim();
        if (!matcher.test(current)) break;
        items.push(current.replace(matcher, "").trim());
        index += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    paragraph.push(trimmed);
    index += 1;
  }

  flushParagraph();
  return blocks;
}
