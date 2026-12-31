# DcfHarnessChatReferenceTextComponent

## What it is

`DcfHarnessChatReferenceTextComponent` (`ngx-decaf-harness-chat-reference-text`) renders user-authored text with
inline file, folder, agent and skill references: `@relative/path` and `@folder/` become the typed coloured
link (the same `@path` spelling the message box draws, quoted `@"my docs/a.md"` with its quotes),
`@agent:<call name>` of a known agent shows its display name, and `/skill` stays a skill pill, while the surrounding prose stays as plain text runs. A file link
uses `--dcf-harness-color-brand-primary-shade` in the message font, with no box, border, padding,
icon or monospace type; a long path breaks and wraps. A folder mention stays coloured text. A file
mention is a library button (`ngx-decaf-button`, native `<button>` inside): click and keyboard open the file in the Files tab through the file
opener registered on `DcfHarnessComposerInsertService` (optional; no opener makes it a no-op), with
hover underline and a visible focus ring. A skill pill whose exact name is a catalog skill with a
source path, when the `AGENT_SKILL_TRANSPORT` and `AGENT_SKILL_PREVIEW_OPENER` tokens are provided,
is a real button that opens the skill source preview; every other skill pill is a plain label. The
known agents come from `HARNESS_CHAT_AGENTS` (the agents plugin binds it); an old message whose agent
is gone renders the raw `@agent:<call name>` text. The module is part of `@decaf-ts/harness-chat/ui` and is the renderer used by the chat message and the
queued-message row for user text.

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
string), `asReference(token)` (narrows a token to its reference shape), `canPreview(token)` (true
when a skill token renders as an interactive skill button) and `openSkill(name)` (asks the opener
to show the preview). Parser helpers live beside the component in `reference-tokens.ts` and are
exported by the entry: `scanReferenceTokens` (the sent-message scanner), `scanReferenceLexemes`
(the raw word-boundary lexemes shared with the composer draft mention layer),
`stripMentionPunctuation`, `parseReferenceTokens`, `hasReferenceTokens`, `referenceBasename` and
the `ReferenceTokenKind`, `ReferenceToken`, `ReferenceTextToken`, `ReferenceChipToken`,
`ReferenceTokenRange`, `ReferenceLexeme` types.

## Behavior contracts

- A file, folder or skill reference is recognized only at text start or after whitespace, so
  `a@b.com` and a mid-path slash stay plain text. An `@agent:<call name>` is recognized wherever the
  shared server rule calls it (parentheses, quotes, bold, before an apostrophe).
- `@path` yields a `file` token with `value` without the `@`, `label` set to the basename and
  `raw` kept as the original spelling; a trailing slash marks a `folder` token; `@agent:<call name>`
  marks an `agent` token; a leading `/name` marks a `skill` token.
- A known agent token (`HARNESS_CHAT_AGENTS`) renders as `data-reference-kind="agent"` with the
  agent display name in `data-slot="link"`, `data-agent-call-name` and the raw spelling in `title`;
  the component loads the agent source when the text has `@agent:` and the source is not loaded yet.
  An unknown agent (for example a deleted one in an old message) stays plain text with its raw spelling.
- Trailing punctuation is stripped from an unquoted `@mention` before it becomes a token; the
  punctuation stays in the following text run. A quoted `@"..."` token keeps its exact path and
  punctuation (so a picked name ending in `)`, `]`, `}` or `!` displays exactly). The parser is
  untouched, so a skill token keeps its case and any trailing dot (`/Review`, `/skill.`); the
  exact token value is looked up in the catalog, so those stay plain labels unless a catalog
  skill has that exact name.
- Empty text yields no tokens. Text without references renders as a single run.
- File and folder tokens render as the typed raw spelling in a `data-slot="link"` element
  (`data-reference-kind` `file` or `folder`, raw in `title`) with the
  `--dcf-harness-color-brand-primary-shade` colour, `wrap-anywhere` wrapping, no surface, border,
  padding, icon or monospace font. A file token renders through the library `ngx-decaf-button`
  (`unstyled`, native `<button>` inside, `data-slot="link"` and `data-reference-kind="file"`
  forwarded by `harnessInnerAria`) with hover underline and focus-visible underline/outline; click
  and keyboard (Enter/Space, native click cancelled so it opens once) call `openFile(value)` on
  `DcfHarnessComposerInsertService` when an opener is registered. A folder token is a `<span>`
  and asks nothing of the opener.
- A skill token keeps the pill (`data-slot="chip"`, `data-reference-kind="skill"`): inline icon
  `sparkles` through `DcfHarnessChatIconComponent`, monospace label, accent `theme.skill`, raw
  spelling in `title` on the plain pill and in the kit tooltip and `aria-label` on the button. A known
  skill pill renders through the library `ngx-decaf-button` (`unstyled`, native `<button>` inside) with
  `data-interactive="true"` and `theme.chipAction`, when the catalog (read through the optional `AGENT_SKILL_TRANSPORT` token)
  lists that exact name with a non-empty `path` and the optional `AGENT_SKILL_PREVIEW_OPENER`
  token is provided; clicking it calls the opener with the skill name. Unknown names, skills
  without a path, and an app without the tokens keep the plain `<span>` pill, and nothing fails.
- The component asks the preview service for the catalog on every skill token; the service reads
  the catalog once, shares the request and asks again only for a name it does not know, once per
  name.
- The component renders caller text as-is; it uses no translation key and never injects HTML.
- The dark palette class is synchronized from `NgxMediaService` and can be disabled per instance.
- Presentation lives only in `theme.ts` (Tailwind utilities; colours from `var(--dcf-harness-*)`
  tokens); the stylesheet carries the `:host` box rule and the monospace rule scoped to the skill
  chip label. The root keeps the non-BEM `dcf-chat-reference-text` hook and structure is exposed
  through `data-slot="run"`, `data-slot="link"`, `data-slot="chip"` and `data-slot="label"`.

## Gotchas

- Do not regress the `data-slot="link"`, `data-slot="chip"`, `data-slot="run"` and
  `data-slot="label"` hooks: the chat message spec and this spec select them.
- The skill rule of the parser stays as delivered: `parseReferenceTokens('run /skill.')`
  keeps the trailing dot inside the skill token (`/skill.`), because punctuation stripping applies
  to `@` mentions only. Do not "fix" it here; the chip `title` shows the raw spelling either way.
  `@agent:<call name>` is the one added reference kind; unknown agents resolve back to their raw text.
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

The spec proves the parser (text runs, file/folder/skill tokens, word boundaries, trailing
punctuation, quoted paths, empty text, `hasReferenceTokens`, `referenceBasename`), the rendering
(typed coloured links without pill or icon, quoted raw spelling, hover/focus classes and wrapping,
file click/keyboard opening and folder not opening, skill pill, plain run, empty text), `[C18]` the
interactive known-skill chip and the plain-label outcomes (unknown name, skill without a path,
missing tokens), the `elementClass` join, the dark palette reaction and a named
`expectSlotRendered` walk over the theme slots.
