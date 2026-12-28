---
components:
  - selector: ngx-decaf-code-editor
    intent: CodeMirror 6 code or formula editor with a two-way document, code-mode diagnostics and a native textarea fallback.
    triggers: [editor de código, code editor, editor de código fonte, caixa de código, code input]
    notFor:
      - when: entering a math formula
        use: ngx-decaf-math-input
---

# code-editor

## Example

```html
<ngx-decaf-code-editor
  [(code)]="source"
  [(mode)]="mode"
  placeholder="return value * 2;"
  ariaLabel="Transform expression"
  height="240px"
  [enableDarkMode]="true"
/>
```

## Common mistakes

- `code` and `mode` are two-way models. Feeding `codeChange` back into `code` is skipped when the value already matches the editor document, so the cursor stays in place.
- `mode="code"` adds line numbers, folding, the lint gutter and JavaScript syntax diagnostics; `mode="formula"` drops them and renders a compact expression field. A mode change reconfigures the existing editor view.
- Install the optional CodeMirror packages; when they fail to load, a native textarea stays editable and emits through the same `code` model. `placeholder` applies to that fallback.
- `height` and `minHeight` apply to code mode only and are ignored in formula mode. Inside a section rendered with `match`, every child is forced to `height: 100%`, so a height set through `className` does not apply.
- The editor surface is always One Dark: `enableDarkMode` toggles only the host `dcf-palette-dark` class, never a light editor theme.
- The component never executes or persists the document; code mode parses JavaScript syntax to report errors only.
- When rendered from a model, pass the initial document as the `code` prop (`@uielement` maps a model property to `value`, which this component does not have). A handler subscribes to `editor.code` / `editor.mode`, because the instance carries no `codeChange` or `modeChange` property.
- The graph editor renders this component only when the application registers it: `{ provide: GRAPH_CODE_EDITOR_COMPONENT, useValue: DcfCodeEditorComponent }` (token from `@decaf-ts/for-angular/diagrams`); without it the nodes show a plain textarea.

## Accessibility

**Built in:** the CodeMirror content element and the fallback textarea receive `ariaLabel`, or the translated `component.code_editor.aria_label` when empty, updated when the active language changes; CodeMirror provides keymaps for editing, history, folding and completion; the host draws one visible focus indicator.
**You must provide:** a specific `ariaLabel` when more than one editor is on screen, and a visible label or heading outside the editor describing the document.

## API

<!-- api:start -->
### `ngx-decaf-code-editor`

Class `DcfCodeEditorComponent` · entry `@decaf-ts/for-angular/code-editor`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `ariaLabel` | `string` | `''` | no |
| `className` | `string` | `''` | no |
| `code` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `height` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `minHeight` | `string` | `''` | no |
| `mode` | `CodeEditorMode` | `'code'` | no |
| `placeholder` | `string` | `''` | no |
| `refreshing` | `boolean` | `false` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `codeChange` | `string` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `modeChange` | `CodeEditorMode` |
| `refreshingChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/code-editor/components/code-editor/README.md) and the [code-editor entry README](../../../src/code-editor/README.md).
