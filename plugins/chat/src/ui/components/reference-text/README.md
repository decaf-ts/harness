# DcfHarnessChatReferenceTextComponent

## What it is

`DcfHarnessChatReferenceTextComponent` (`ngx-decaf-harness-chat-reference-text`) renders user-authored text with
inline file, folder and skill references: `@relative/path` becomes a file chip, `@folder/` a folder
chip and `/skill` a skill chip, while the surrounding prose stays as plain text runs. A skill chip
whose exact name is a catalog skill with a source path, when the `AGENT_SKILL_TRANSPORT` and
`AGENT_SKILL_PREVIEW_OPENER` tokens are provided, is a real button that opens the skill source
preview; every other chip is a plain label. The module is part of `@decaf-ts/harness-chat/ui` and is the
renderer used by the chat message for user text.

## Consumer API

```html
<ngx-decaf-harness-chat-reference-text [text]="text.text" />
```

| Name | Default | Purpose |
| --- | --- | --- |
| `text` | `''` | User-authored text to split into text runs and reference chips. |
| `className` | `''` | Caller classes joined to the root slot through `elementClass`. |
| `uid` | generated | Unique component instance id (`IDecafComponent`). |
| `locale` | `''` | Application locale (`IDecafComponent`). |
| `refreshing` | `false` | Whether the component is refreshing (`IDecafComponent`). |
| `enableDarkMode` | `true` | Whether the component follows the media service dark palette. |

Public members: `tokens` (computed `ReferenceToken[]`), `elementClass` (computed root class
string), `asReference(token)` (narrows a token to its chip shape), `canPreview(token)` (true when
the chip renders as an interactive skill button) and `openSkill(name)` (asks the opener to show
the preview). Parser helpers live beside the component in `reference-tokens.ts` and are exported
by the entry: `scanReferenceTokens` (the sent-message scanner), `scanReferenceLexemes` (the raw
word-boundary lexemes shared with the composer draft mention layer), `stripMentionPunctuation`,
`parseReferenceTokens`, `hasReferenceTokens`, `referenceBasename` and the `ReferenceTokenKind`,
`ReferenceToken`, `ReferenceTextToken`, `ReferenceChipToken`, `ReferenceTokenRange`,
`ReferenceLexeme` and `ReferenceToken` types.

## Behavior contracts

- A reference is recognized only at text start or after whitespace. `a@b.com` and a mid-path slash
  stay plain text.
- `@path` yields a `file` chip with `value` without the `@`, `label` set to the basename and `raw`
  kept as the original spelling; a trailing slash marks a `folder` chip; a leading `/name` marks
  a `skill` chip.
- Trailing punctuation is stripped from an unquoted `@mention` before it becomes a chip; the
  punctuation stays in the following text run. A quoted `@"..."` token keeps its exact path and
  punctuation (so a picked name ending in `)`, `]`, `}` or `!` displays exactly). The parser is
  untouched, so a skill token keeps its case and any trailing dot (`/Review`, `/skill.`); the
  exact token value is looked up in the catalog, so those stay plain labels unless a catalog
  skill has that exact name.
- Empty text yields no tokens. Text without references renders as a single run.
- Every chip carries `data-reference-kind` (`file`, `folder` or `skill`) and renders the kind icon
  through `DcfHarnessChatIconComponent` (`file` glyph, `sparkles` for a skill). The raw spelling is
  exposed as `title` and `aria-label`.
- File and folder chips stay non-interactive labels and use the derived `--dcf-harness-color-brand-primary-shade` text token (AA on the user message surface). A skill chip renders through the library
  `ngx-decaf-button` (`unstyled`, native `<button>` inside) with the raw token as its accessible
  name and host `title`, plus `data-interactive="true"` and `theme.chipAction`, when the catalog
  (read through the optional `AGENT_SKILL_TRANSPORT` token) lists that exact name with a non-empty
  `path` and the optional `AGENT_SKILL_PREVIEW_OPENER` token is provided; clicking it calls the
  opener with the skill name. Unknown names, skills without a path, and an app without the tokens
  keep the plain `<span>` chip, and nothing fails.
- The component asks the preview service for the catalog on every skill token; the service reads
  the catalog once, shares the request and asks again only for a name it does not know, once per
  name.
- The component renders caller text as-is; it uses no translation key and never injects HTML.
- The dark palette class is synchronized from `NgxMediaService` and can be disabled per instance.
- Presentation lives only in `theme.ts` (Tailwind utilities; colours from `var(--dcf-harness-*)`
  tokens); the stylesheet carries the `:host` box rule only. The root keeps the non-BEM
  `dcf-chat-reference-text` hook and structure is exposed through `data-slot="run"`,
  `data-slot="chip"` and `data-slot="label"`.

## Gotchas

- Do not regress the `data-slot="chip"`, `data-slot="run"` and `data-slot="label"` hooks: the
  chat message spec and this spec select them.
- The parser is delivered behavior and stays byte-identical: `parseReferenceTokens('run /skill.')`
  keeps the trailing dot inside the skill token (`/skill.`), because punctuation stripping applies
  to `@` mentions only. Do not "fix" it here; the chip `title` shows the raw spelling either way.
- `referenceBasename('src/agent/')` is `''`; only folder values from the parser are trimmed of the
  trailing slash before the label is derived.
- The parser is stateful through its regular expression (`lastIndex` is reset per call); never call
  it concurrently from a shared instance in a hot path without accounting for that.
- The chip label truncates through the `label` slot; the full path is only available in `title` and
  `aria-label`.
- The skill button is a native button: it carries the focus ring through `theme.chipAction`; never
  turn the span chip into a focusable element.

## Testing

```bash
NO_COLOR=1 npm run test:frontend -- '../../../plugins/chat/src/ui/components/reference-text/*.spec.ts'
```

The spec proves the parser (text runs, file/folder/skill chips, word boundaries, trailing
punctuation, empty text, `hasReferenceTokens`, `referenceBasename`), the rendering (one chip per
reference, kind attributes, raw title and accessible name, kind icons, plain run, empty text),
`[C18]` the interactive known-skill chip and the plain-label outcomes (unknown name, skill without
a path, missing tokens), the `elementClass` join, the dark palette reaction and a named
`expectSlotRendered` walk over the theme slots and the three `chips` keys.
