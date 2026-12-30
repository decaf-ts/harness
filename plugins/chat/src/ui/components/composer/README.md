# DcfHarnessChatComposerComponent

`DcfHarnessChatComposerComponent` is the prompt entry point for agent chat. It keeps a controlled draft, sends on Enter, preserves Shift+Enter line breaks, and exposes slash-command queries for the surrounding chat UI.

## Import

```ts
import { DcfHarnessChatComposerComponent } from "@decaf-ts/harness-chat/ui";
```

## Usage

```html
<ngx-decaf-harness-chat-composer
  [value]="draft"
  [running]="isRunning"
  (valueChange)="draft = $event"
  (send)="sendPrompt($event)"
  (stop)="stopResponse()"
  (slashQuery)="showCommands($event)"
/>
```

The input is rendered by the library `DcfTextAreaComponent`; the label is a linked `DcfLabelComponent` (`ngx-decaf-label`), and send and stop actions use `DcfButtonComponent`. The textarea is labelled by a translated label, and both actions carry translated accessible names mirrored as `title` tooltips. The composer root exposes `data-testid="chat-composer"` and `data-running`, the text area host `data-testid="chat-composer-input"`, and the status hint `data-testid="chat-composer-hint"`.

The composer owns the rounded card and bottom action row. Project an attachment control into `[chatComposerStart]` and model or visibility controls into `[chatComposerEnd]`. Unmatched projected content remains after the row for compatibility. Send and stop render as icon-only buttons with translated screen-reader names.

## Inputs

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `value` | `string` | `''` | Initial or externally controlled draft. |
| `running` | `boolean` | `false` | Show stop action and disable sending. |
| `disabled` | `boolean` | `false` | Disable text input and actions. |
| `disabledWhileRunning` | `boolean` | `true` | Lock the text field while a response runs. |
| `queueWhileRunning` | `boolean` | `false` | Keep the input enabled while running; Enter with a draft emits `send` for queueing instead of stopping. |
| `clearOnSend` | `boolean` | `true` | Clear the draft after emitting a prompt. |
| `refocusOnSend` | `boolean` | `true` | Focus the text area after sending. |
| `placeholder` | `string \| null` | translated default | Override the placeholder. |
| `minRows`, `maxRows` | `number` | `1`, `6` | Set initial rows and auto-grow ceiling. |
| `uid`, `locale`, `refreshing`, `enableDarkMode`, `className` | shared component inputs | — | Shared runtime, palette, and styling contract. |
| `ariaLabel` | `string` | translated default | Override the composer label. |

## Outputs

| Output | Type | Purpose |
| --- | --- | --- |
| `valueChange` | `string` | Draft changes, including a clear after send. |
| `send` | `string` | Trimmed prompt ready for submission. |
| `stop` | `void` | User requested the active response to stop. |
| `slashQuery` | `string \| null` | Current leading slash query, or `null` outside a query. |

## Behavior

- Enter sends a non-empty draft. Shift+Enter inserts a line break, and IME composition Enter is ignored.
- Sending trims the emitted value. The draft clears and regains focus according to the corresponding inputs.
- While running, the send action becomes stop. The text area can remain editable by setting `disabledWhileRunning` to `false`. With `queueWhileRunning`, Enter on a non-empty draft emits `send` and clears the field while the turn keeps running; Enter on an empty draft does nothing. The Stop button always calls `requestStop()` and emits `stop` (never queues), even when a draft is present; the draft stays in the field.
- Slash input emits its query until whitespace is entered. `acceptSlashCommand` inserts a command and focuses the field.
- The textarea grows to `maxRows`, then scrolls internally.
- Caller classes are appended to the root theme slot. `enableDarkMode` follows the media service palette when enabled.

Visible labels and status text use the `component.agent.composer` English and Portuguese catalog entries. The prompt placeholder uses `promptPlaceholder`. Focus indicators and action target sizes are included in the component theme.

- `insertionPoint()` reads the selection and the draft; `insertAtCursor(text, at)` replaces that selection
  while the draft is unchanged, and uses the present caret otherwise. Picks, removals and insertions use the browser's `insertText` command over the selected range so the native undo/redo history stays single; the component keeps no undo stack and leaves Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y to the browser.

## Testing

The spec checks the signal contract, both projected slots and the default slot, send/stop click and Enter behavior, every theme slot, dark mode, accessible names, and focus targets.

## Workspace contract additions

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `theme` | `Partial<IChatComposerTheme>` | — | Theme override merged with `mergeTheme`; templates read `resolvedTheme()`. |
| `background` | `ChatComposerBackground` (`'none'`, `'transparent'`, or a theme fill with a valid ink) | `'none'` | Card surface fill from the theme `background` record; `'none'` is transparent. |
| `hasAttachments` | `boolean` | `false` | Keeps Send enabled on an empty draft while a file is staged. |
| `labelOutOfFlow` | `boolean` | `false` | Opt-in: positions the visually hidden label absolutely so it adds no row gap (the workspace composer passes `true`; default keeps the pre-change gap). |
| `stopping` | `boolean` | `false` | The stop was asked and is not confirmed: the Stop button is dimmed and emits nothing. |
| `sendLabel`, `stopLabel` | `string` | library keys | Translation keys of the Send and Stop accessible names. |
| `placeholder` | `string` | `component.agent.composer.promptPlaceholder` | Translation key; the value always goes through the translate pipe (a non-key renders as given). |

`[chatComposerTop]` projects content into the `<form>` card before the label and textarea (the workspace chat puts the attachment pill row there). The default theme's `root` slot no longer carries background utilities; the fill moved to the `background` record and the default `'none'` is transparent (do not regress: C38 pins every other default slot byte for byte). Optional `sendGlyph` / `stopGlyph` theme slots replace the sprite glyph with a CSS mask.

## Slash-menu combobox contract

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `slashMenuOpen` | `boolean` | `false` | Host opened a slash-command menu over the composer; keys route to it while focus stays in the textarea. |
| `slashMenuId` | `string \| null` | `null` | DOM id of the menu listbox, written to the textarea `aria-controls`. |
| `slashActiveDescendant` | `string \| null` | `null` | DOM id of the highlighted option, written to `aria-activedescendant`. |

| Output | Type | Purpose |
| --- | --- | --- |
| `slashNavigate` | `number` | `1`/`-1` when ArrowDown/ArrowUp should move the highlight. |
| `slashPick` | `void` | Enter and Tab accept the highlighted row. |
| `slashDismiss` | `void` | Escape and Shift+Tab close the menu. |

While `slashMenuOpen` is true the textarea carries `aria-controls`, `aria-expanded="true"` and
`aria-activedescendant`; all three are removed when the menu closes. Tab and Enter route to the menu
only when `slashActiveDescendant` names a highlighted option: with the open menu empty (for example
`/nope` showing `No matching commands`, a full command alias or a hidden skill name) Enter falls
through to normal submit (the host refuses the unknown line and keeps the draft) and Tab/Shift+Tab
move focus; Shift+Enter still inserts a line break in a multi-line draft. The defaults keep
`DcfAgentChatComponent` and `DcfAgentComposerShellComponent` unchanged (`DcfAgentChatComponent` still
inserts the chosen command).


## Mention highlight layer

`DcfHarnessChatComposerComponent` draws a `textarea`-aligned layer behind the input with the
same text, typography and wrapping so known workspace `@path` mentions render as coloured links
with `--dcf-harness-color-brand-primary-shade` (the derived AA shade of `--dcf-harness-color-brand-primary`,
the same token used by sent-message references) without leaving the native textarea. The layer is `aria-hidden` and `pointer-events-none`; the textarea
keeps its name, value and native caret/selection, with transparent text (visible caret and native
selection highlight) while the layer shows the glyphs. While an IME composition runs the layer hides
and the textarea uses native text. The layer is rendered only while the draft contains at least
one known mention; plain drafts and unknown `@path` tokens stay in the native textarea, avoiding
a second copy of a large draft. The layer and the textarea share one CSS grid cell, so they
get the same width and wrapping without inline styles; both reserve the same scrollbar gutter
(`scrollbar-gutter: stable`), the layer keeps `overflow: hidden` and the textarea keeps its
native scroll. Code copies the textarea's `scrollTop` onto the layer (never a style attribute),
and auto-grow resizes both with the textarea.

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `knownPaths` | `readonly KnownDraftPath[]` | `[]` | Workspace-relative paths (`{ relative, kind }`) that count as known; only `@path` tokens resolving to one get colour and click handling, including quoted `@"my docs/"` spellings. An unquoted token is tried exactly first (names ending in `)`, `]`, `}` or `!`), then without trailing sentence punctuation. Unknown hand-typed paths stay plain text. |
| `mentionOpen` | `output<string>` | — | Emits the relative path when a single click lands on a highlighted file mention (double-click keeps native word selection). |

Known agents come from the chat's `HARNESS_CHAT_AGENTS` source (the agents plugin binds it): a
`@agent:<call name>` of a known agent, found by the shared server call rule wherever the server calls it
(parentheses, quotes, bold, before an apostrophe), is marked in the layer with `data-mention-agent` and
the agent name in `data-agent-name`, while an unknown or pasted token stays plain. `acceptAtFileReference`,
`acceptAtAgentReference` and `removeAtFileToken` replace their range with
`document.execCommand('insertText')`, so picks, typing, undo and redo share the browser's single
history. The component keeps no undo stack. Mentions make no chip; editing the text removes them like any word. The link
colour lives in `chatComposerMentionTheme` (`theme.ts`); `IChatComposerTheme` is unchanged.

Alignment limits: the layer reuses `resolvedTheme().input`, so a theme override that changes font
metrics must keep them on that slot; `color-mix()` in the token definition needs a modern browser.
The layer follows the textarea's `scrollTop` and the shared grid keeps the inner width, including
the reserved scrollbar gutter; layout is verified against wrap, long paths, scroll, auto-grow,
390 px, zoom, font sizes 12 and 20, resize, with and without a scrollbar, and two palette themes
in the composer spec, browser screenshots and the Storybook story.
