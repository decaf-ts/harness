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
| `linkHandler` | `null` | Called with the address when a reader activates a link (click or Enter). Return `true` when the handler took the link, so the browser does not follow it; `false` leaves the native link. |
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

`shareDefinitions(sources)` is for a host that reads one document in parts: each part gets only the definitions whose name it uses.

They import no Angular: their tests are `plugins/core/tests/unit/markdown.test.ts`.

## What it draws

CommonMark and GFM: nested emphasis, strikethrough (`~~` only: `10~20` is a range), links with title, reference links, bare addresses, hard
line breaks, lists and code inside quotes and items, tables. Kept as the text that was written: raw HTML (the Markdown
around the tags is read), checkboxes of a task list, footnotes. Math is not read.

Beyond CommonMark, as people write it:

- `**` beside punctuation with no space around it is bold: `**重要：**内容`, `请**「注意」**后面`, `**Note:**text`. `src/**/*.ts` stays text.
- An address written alone ends at full-width punctuation (`，。；：！？（）「」` and the like), so `访问https://a.test/x，然后` links only the address.

As CommonMark says, a line such as `[ERROR]: timeout` is the definition of a reference and draws nothing; with more words
(`[ERROR]: timeout in the server`) it is text. Write it in a code block to be sure. YAML front matter is the job of the host: the file preview
splits it from the body and draws it above the page.

## Do not regress

- **No HTML string.** Angular templates only: no `innerHTML`, no bypass of the sanitizer.
- **Links.** `isSafeMarkdownHref` decides on the final address, after the parser decoded entities and escapes, for every kind of
  link and image. What it refuses is drawn as its label. `http(s)` links open in a new tab with `rel="noopener noreferrer"`.
  The optional `linkHandler` is asked when a link is activated (click or Enter); the component stays generic and only stops the
  browser when the handler returns `true`.
- **Limits.** 40 levels of nodes, 64 quote or list markers on a line, 1000 marker runs and 200 images in a paragraph, 2000 empty cells
  added to the short rows of a table, 8000 characters in an address written alone. What is over them is
  text. Without them a few KB of `*a *a ...`, `> > ...` or `![![...` stop the page for seconds.
- **Open syntax** is closed only while streaming; the finished text is read as it is. An open link shows its label.
- **No partial address while streaming.** Every address on screen is one of the finished text (`GrowingLeaf` in `parse.ts`). An address written
  alone waits for a space after it, and for the end of the block when an unpaired `[` comes before it; any link waits after an open code span, tag or
  image; a definition counts once its line ended. A node with no position is never proven. The tests cut a README at every character.
- A `-` under a paragraph does not turn it into a heading while streaming.
- **Work while streaming.** Only the last two blocks, the last two items or rows of the last list or table, or the last 400 characters or so of a long
  paragraph (up to 2000 when a marker in it has no pair) are read again. 40 KB in updates of 20 characters take about one second in all, as a list, an
  indented list or one paragraph. Still read whole at each update: a quote, one item with all it holds (10 KB take about 5 s in all), a fence that is indented and a text
  with no spaces. A test counts the characters read.
- **Fade.** What is new is decided by position in the visible text, so closing a marker never fades shown text again. Only the added text sits in
  `span[data-slot="fade"]`; it goes away at the next update after its 200 ms, or when `streaming` ends, with no timer. The first text, a replaced
  one and fenced code never fade. `MARKDOWN_FADE_MS` and the duration in the `fade` slot change together.
- **White space.** No space around a text in the template: it would be drawn between the words.

Spec: `markdown.component.spec.ts`, run with `npm run test:frontend -- '../../../plugins/core/src/ui/components/markdown/*.spec.ts'`.
