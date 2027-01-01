# DcfHarnessChatCodeBlockComponent

## What it is

`DcfHarnessChatCodeBlockComponent` (`ngx-decaf-harness-chat-code-block`) displays source code with an optional
header and a small language-aware tokenizer. It preserves every input character and can emit the
original source through its copy action.

## Consumer API

```html
<ngx-decaf-harness-chat-code-block
  language="typescript"
  filename="example.ts"
  [code]="source"
  (copy)="recordCopy($event)"
/>
```

| Name | Default | Purpose |
| --- | --- | --- |
| `code` | `''` | Exact source text to display. |
| `language` | `null` | Selects keyword and comment rules. |
| `filename`, `title` | `null` | Optional header labels, with title taking precedence. |
| `copyable` | `true` | Shows the library copy button. |
| `highlight` | `true` | Enables tokenization; false renders one plain token. |
| `showHeader` | `true` | Hides the title and copy action together. |
| `wrapLines` | `false` | Wraps long lines from the start (the wrap toggle cannot turn it off); for dialogs that must not scroll sideways. |
| `copy` | — | Emits the source code even if the clipboard is unavailable. |

`className` augments the figure's theme root classes. `uid`, `locale`, `refreshing` and
`enableDarkMode` are included for consistency with other Decaf components.

## Behavior contracts

- The header title resolves in this order: explicit `title`, `filename`, `language`, translated
  default (`component.agent.codeBlock.label`).
- The toolbar copy control is a shared Decaf button with a translated accessible name
  (`component.agent.codeBlock.copy` / `component.agent.codeBlock.copied`) and visible focus.
- The `pre` region is keyboard focusable so code can be scrolled without a pointer.
- Code is rendered through escaped Angular text interpolation, including strings that look like
  HTML.
- Copy confirmation resets after two seconds; its timer is cleared when the component is destroyed.
- Token colors and layout are declared in `theme.ts`; the component SCSS only establishes the host
  box. Reduced motion is respected by the button transition utilities.
- `enableDarkMode` follows the shared Decaf dark palette class through `NgxMediaService`.

## Gotchas

- The tokenizer (`tokenizeAgentChatCode`) is a display helper rather than a parser: it recognizes
  common TypeScript, Python and shell keywords, comments, strings, numbers, literals and
  punctuation, and leaves unsupported syntax in plain tokens. It never parses or executes source.
- Clipboard rejection is tolerated; consumers still receive the original `copy` output.
- Copy state is local to the component and never alters the source document.
- Token classes are documented Tailwind palette utilities (gray / success / warning / primary /
  secondary-light / neutral). Do not reintroduce hex, `rgb()`/`hsl()`, `color-mix()` or
  `--gx-code-*` variable fallbacks: the styling contract forbids off-palette colour literals.

## Testing

```bash
npm run test:frontend -- '../../../plugins/core/src/ui/components/code-block/*.spec.ts'
```

The spec renders the component for real and proves the tokenizer, the header precedence, the copy
flow, the accessibility contract and every theme slot and token type through the DOM.

## Theme, revealable actions and wrap

`theme` accepts a partial `IChatCodeBlockTheme` merged by `mergeTheme`. The opt-in `revealActions`
input groups the header controls in the `actions` slot (for example to reveal them on hover or
focus-within), and `wrapToggle` adds a wrap control with `aria-pressed` that toggles the `preWrap`
slot on both the `pre` and the `code` element (the `code` element owns `whitespace-pre`, so the
modifier goes on it too) and the translated `component.agent.code_block.wrap` label. `wrapLines`
turns that wrapping on from the start and keeps it on. The copy label in reveal mode uses
`component.agent.code_block.copy` / `component.agent.code_block.copied`. Defaults keep the
original header DOM and visible copy control.
