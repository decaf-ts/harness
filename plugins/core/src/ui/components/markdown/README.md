# DcfHarnessMarkdownComponent

The one Markdown reader of the harness: `ngx-decaf-harness-markdown`. The chat and the file preview draw with it; any
other place that shows Markdown does too.

## Use

```ts
import { DcfHarnessMarkdownComponent } from "@decaf-ts/harness-core/ui/markdown";
```

```html
<ngx-decaf-harness-markdown [text]="source" [streaming]="isStreaming" [theme]="markdownTheme" [codeTemplate]="code" />
<ng-template #code let-node><my-code-block [code]="node.value" [language]="node.lang" /></ng-template>
```

It is also in `@decaf-ts/harness-core/ui`. `src/ui` takes it only from `.../ui/markdown`: that entry imports no `@harness/*`, and the
other one does, which would close an import cycle.

| Input | Default | Purpose |
| --- | --- | --- |
| `text` | `''` | Markdown source. |
| `blocks` | `null` | Blocks already read by `parseMarkdown`, in place of `text`: for a host that also needs the headings or images. |
| `streaming` | `false` | The source is growing: caret after the last text, new text fades in, open syntax is drawn as if closed. |
| `codeTemplate` | `null` | Draws a code block (`{ $implicit: Code }`: `value`, `lang`). Without it, a plain `pre`. |
| `imageTemplate` | `null` | Draws an image (`{ $implicit: MarkdownImage }`: `url`, `alt`, `linked`). Without it, a link to the address: nothing is loaded. |
| `headingLevels` | `3` | Deepest heading element, 1 to 5; `data-level` keeps the level written. |
| `anchors` | `false` | Puts the `headingSlug` of each heading in `data-slug`. |
| `theme` | - | Partial `IHarnessMarkdownTheme` over `harnessMarkdownTheme`. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | shared defaults | Decaf component API. |

## Files

| File | Holds |
| --- | --- |
| `parse.ts` | The grammar (`mdast-util-from-markdown` and GFM), what is safe to draw, the limits. `parseMarkdown(source)` |
| `streaming.ts` | `completeMarkdown` closes what is open at the end; `StreamingMarkdown` reads only the last parts again |
| `fade.ts` | Which text is new |

They import no Angular: their tests are `plugins/core/tests/unit/markdown.test.ts`.

## What it draws

CommonMark and GFM: nested emphasis, strikethrough (`~~` only: `10~20` is a range), links with title, reference links, bare addresses, hard
line breaks, lists and code inside quotes and items, tables. Kept as the text that was written: raw HTML (the Markdown
around the tags is read), checkboxes of a task list, footnotes. Math is not read.

## Do not regress

- **No HTML string.** Angular templates only: no `innerHTML`, no bypass of the sanitizer.
- **Links.** `isSafeMarkdownHref` decides on the final address, after the parser decoded entities and escapes, for every kind of
  link and image. What it refuses is drawn as its label. `http(s)` links open in a new tab with `rel="noopener noreferrer"`.
- **Limits.** 40 levels of nodes, 64 quote or list markers on a line, 1000 marker runs and 200 images in a paragraph. What is over them is
  text. Without them a few KB of `*a *a ...`, `> > ...` or `![![...` stop the page for seconds.
- **Open syntax** is closed only while streaming; the finished text is read as it is. An open link shows its label and never a
  partial address, and a bare address at the end is not a link until something follows it. A `-` under a paragraph does not turn it into a heading.
- **Work while streaming.** Only the last two blocks, or the last two items or rows of the last list or table, are read again. The kept nodes
  are the same objects.
- **Fade.** What is new is decided by position in the visible text, so closing a marker never fades shown text again. Only the added text sits in
  `span[data-slot="fade"]`; it goes away at the next update after its 200 ms, or when `streaming` ends, with no timer. The first text, a replaced
  one and fenced code never fade. `MARKDOWN_FADE_MS` and the duration in the `fade` slot change together.
- **White space.** No space around a text in the template: it would be drawn between the words.

Spec: `markdown.component.spec.ts`, run with `npm run test:frontend -- '../../../plugins/core/src/ui/components/markdown/*.spec.ts'`.
