# DcfHarnessChatMarkdownComponent

## What it is

`DcfHarnessChatMarkdownComponent` (`ngx-decaf-harness-chat-markdown`) renders the assistant markdown subset
through Angular templates only: paragraphs, ATX headings, fenced code blocks (delegated to
`ngx-decaf-harness-chat-code-block`), block quotes, ordered/unordered lists with nesting, GFM tables,
horizontal rules, inline code, strong, emphasis and safe links. Raw HTML is never interpreted.

## Consumer API

```html
<ngx-decaf-harness-chat-markdown [text]="source" [streaming]="isStreaming" [theme]="markdownTheme" />
```

| Name | Default | Purpose |
| --- | --- | --- |
| `text` | `''` | Markdown source; an unterminated fence stays an open code block while streaming. |
| `streaming` | `false` | Flags the root with `data-streaming` and renders the inline `caret` slot after the last paragraph/heading/quote/list item while the source grows. The text added since the last update fades in (`fade` slot, 200 ms, opacity only) and inline syntax still open at the end is drawn as if it were closed. |
| `theme` | — | Partial `IChatMarkdownTheme` merged with `chatMarkdownTheme`. |
| `codeBlockTheme` | — | Partial `IChatCodeBlockTheme` forwarded to every fenced code block. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | shared component defaults | Decaf component API. |

Public helpers narrow blocks for the template (`asParagraph`, `asHeading`, `asCode`, `asQuote`,
`asList`, `asTable`) and resolve link targets (`inlineHref`, `isExternalLink`).

## Parser

`plugins/chat/src/shared/markdown.ts` exports `parseChatMarkdown(source)` plus the block and inline
types. `tokenizeChatMarkdownInline` emits `text`, `code`, `strong`, `em` and `link` tokens; a link
is emitted only when `isSafeMarkdownHref` accepts `http(s):`, `mailto:`, absolute and relative
paths (other schemes become plain label text). Fences, headings, quotes, nested lists, tables and
horizontal rules are parsed as typed blocks with no DOM or HTML strings.

`parseChatMarkdown(source, true)` is for a growing source: `completeChatMarkdownInline` closes the strong, emphasis or
code still open in its last run and shows an open link as its label, never with a partial address. The finished text is
parsed as it is, so a `**` that never closed shows then. Spec: `plugins/chat/tests/unit/markdown.test.ts`.

## Gotchas

- External http(s) links render with `target="_blank"` and `rel="noopener noreferrer"`.
- Fenced code blocks use `ngx-decaf-harness-chat-code-block` with `revealActions` and `wrapToggle` on.
- Inline tokens are rendered with no template whitespace between tokens and paragraphs use normal white-space, so paragraphs never start with a stray space and inline code chips leave no gap before a following comma or period.
- Streaming fade (`fade.ts`), do not regress: what is new is decided by position in the visible text, so closing `**`, a
  link or a code token never fades shown text again. Only the added text sits in `span[data-slot="fade"]`; the span goes
  away at the next update after its 200 ms, or when `streaming` ends, and there is no timer. The first text of the
  component, a replaced text and fenced code never fade. The spans never change `textContent`.
- `CHAT_MARKDOWN_FADE_MS` and the duration in the `fade` slot of `theme.ts` change together.
- `harness-file-preview` keeps its own smaller parser; the two are intentionally separate today.

Spec: `markdown.component.spec.ts`, run with `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`.
