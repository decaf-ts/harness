# HarnessFilePreviewComponent (`ngx-decaf-harness-file-preview`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Presentational preview of a harness workspace file (`plugins/core/src/ui`, entry `@decaf-ts/harness-core/ui`).
It renders markdown through the reader of the core plugin (`ngx-decaf-harness-markdown`,
`@decaf-ts/harness-core/ui/markdown`), raster images through an authenticated blob URL, and
everything else as preformatted text with no syntax highlighting. It never fetches: the
host supplies every value. Styling comes from `harnessFilePreviewTheme` (`theme.ts`); the
component implements `IDecafComponent`, carries `@Dynamic()` and OnPush, and follows the
media service's dark palette.

## Consumer API

```html
<ngx-decaf-harness-file-preview
  [path]="path"              <!-- workspace-relative path; also the image alt fallback -->
  [kind]="kind"              <!-- 'markdown' | 'image' | 'text' | 'code'; default 'text' -->
  [text]="text"              <!-- markdown/source text; ignored for images -->
  [imageUrl]="imageUrl"      <!-- blob URL for images, or null while loading -->
  [className]="extra"        <!-- appended to the root slot -->
  [enableDarkMode]="true"    <!-- follows NgxMediaService.isDarkModeSignal() when true -->
/>
```

No outputs. `uid`, `locale` and `refreshing` complete the `IDecafComponent` surface.

## Kind classification

`filePreviewKind(path)` is exported and classifies by extension, ignoring query/hash
suffixes and handling dotfiles:

- `markdown`: `md`, `markdown`, `mdx`.
- `image`: `png`, `jpg`, `jpeg`, `gif`, `webp`, `bmp`, `ico`, `avif`. `svg` is deliberately
  **not** an image here; it renders as code, so a file cannot inject markup.
- `code`: the common source/config/markup/script set plus the extensionless basenames
  `dockerfile`, `makefile`, `gemfile`, `rakefile`.
- everything else: `text`.

## Markdown

What is read and how is in the README of the reader (`plugins/core/src/ui/components/markdown/README.md`): CommonMark and
GFM. This component keeps, around it:

- **Raw HTML**: `markdownSegments` cuts the text into Markdown and blocks of raw HTML, and only those go through
  `[innerHTML]`, sanitized by Angular. Tags inside a paragraph stay text. Each Markdown run is read by itself, with
  only the definitions each run uses (`shareDefinitions`).
- **Front matter**: a YAML block between two `---` or `...` that starts on the first line is split from the body and drawn above the page (`splitFrontMatter`, `frontMatterFields`): its top-level fields when it is a mapping, else its source verbatim.
- **Images**: `resolveImage` loads the relative ones; until it does, or without it, the description shows.
- **Code**: `pre` with the language in `data-lang`, or the Mermaid renderer.
- **Navigation and anchors**: any heading gets an anchor in `data-slug` and a row in the navigation
  drop-down (`ngx-decaf-harness-menu`, label and accessible name `harness.workspaces.preview.contents`,
  rows indented by heading level through the menu's `indent`). The drop-down opens from a small icon
  button (`harness-file-preview-toc-toggle`) with the kit tooltip, placed right after the document
  title when the page starts with a level-1 heading; without a title the button sits at the top of
  the content; with no headings there is no button and no menu. Choosing a row scrolls to that
  heading. There is no contents box at the top any more.
- **Look**: `harnessFilePreviewMarkdownTheme`. Levels 5 and 6 share the `heading5` slot.

## Link policy (do not regress)

The reader draws an anchor only for an address `isSafeMarkdownHref` accepts. `http(s)://` with a host, `mailto:`,
`#fragment`, absolute paths starting with a single `/` and relative paths render as anchors;
other schemes, including `javascript:` and `data:`, backslash-bearing targets and
protocol-relative `//host` render as plain label text. External `http(s)://` anchors carry
`target="_blank"` and
`rel="noopener noreferrer"`; the other safe links carry neither.

## Loading state

An image preview without `imageUrl` renders `ngx-decaf-spinner`; the spinner's
`role="status"` region announces the translated `harness.workspaces.fileLoading` text, and
the same text renders visibly beside it (`aria-hidden` so it is announced once). The image
alt is `path`, falling back to the translated `harness.workspaces.preview.image` key.

## Gotchas

- **Stable selectors are `data-testid` hooks** (a table is `data-slot="table"`, of the reader): `harness-file-preview` (root),
  `harness-file-preview-surface`, `harness-file-preview-pre`, `harness-file-preview-markdown`,
  `harness-file-preview-image`, `harness-file-preview-empty`, `harness-file-preview-title`,
  `harness-file-preview-nav-row`, `harness-file-preview-toc-toggle` and the menu rows under
  `harness-file-preview-nav-heading-<n>`; the root also keeps the non-BEM `dcf-harness-file-preview` class.
  Images render through `ngx-decaf-image`.
- **Where the navigation button appears**: this preview is shared, so the button replaces the old
  contents box wherever it is drawn: the Files tab preview and the Files editor Markdown preview
  (`plugins/files/src/ui/components/{tab,editor}`), the Markdown reading view of the git diff
  (`plugins/git/src/ui/components/diff`) and the undrawn workspaces page.
- **`svg` stays code**: raster formats only in `IMAGE_EXTENSIONS`; adding SVG to the image set
  turns a markdown viewer into a script surface.
- **Heading level 6 reuses `heading5`**; there is no `heading6` slot.
- The component is layout-flex (`min-height: 0; flex: 1 1 auto`); it fills its host box and
  scrolls internally. Put it inside a sized container or it collapses to content height.
- Keys under `harness.workspaces.*` are library-owned; rewind-style consumer-owned keys are
  not used here.

## Spec

`harness-file-preview.component.spec.ts` proves the classification, the safe-link lists,
every rendering mode, the spinner loading state, every theme slot through the DOM, the
`IDecafComponent` members, the dark-palette toggle and axe WCAG A/AA.

```bash
npm run test:fast -- --include='**/harness-file-preview*.spec.ts'
```
