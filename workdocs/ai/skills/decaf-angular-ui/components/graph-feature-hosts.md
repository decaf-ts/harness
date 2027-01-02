---
components:
  - selector: app-code-editor
    internal: true
---

# graph-feature-hosts

## Example

```html
<ngx-decaf-model-builder
  [structuredOutputMode]="true"
  [definition]="definition()"
  (structuredOutputChangeEvent)="onDefinitionChange($event)"
/>
```

## Common mistakes

- Binding builder inputs such as `preview` or `flavour` on this host: it only accepts `definition` and `structuredOutputMode` (and forwards only inputs the registered component declares; the `/builders` model builder declares both now).
- Importing `DcfModelBuilderComponent` from `/builders` in the same template as this host: both own `ngx-decaf-model-builder`.
- Skipping the `GRAPH_MODEL_BUILDER_COMPONENT` provider and expecting the full builder UI: without it the host falls back to a plain JSON textarea.
- Expecting a fallback textarea emission on empty input: blank text emits nothing, and non-JSON text is emitted as `{ model: raw }`.
- Expecting `(ngComponentOutletActivate)` to fire: Angular 21's `NgComponentOutlet` has no activation output; the host subscribes to the registered component's output through `outlet.componentInstance` after the first render.

## Accessibility

**Built in:** The fallback textarea carries `aria-label="Structured output definition"`.
**You must provide:** a `GRAPH_MODEL_BUILDER_COMPONENT` registration for the real builder UI, an accessible label for the registered component, and a handler for `structuredOutputChangeEvent`.

## Internal parts

- `app-code-editor` is the code-editor host rendered by the code parameter, the condition editor and the port field; it renders the component registered with `GRAPH_CODE_EDITOR_COMPONENT` or a labelled `ion-textarea` fallback and emits `codeChange`. It forwards only the inputs the registered component declares (`mode`, `code`, `placeholder`, `ariaLabel`) and listens to its `codeChange` output or, when `code` is a `model()`, to the `code` signal itself. Replacing `code` from outside emits nothing.

## API

<!-- api:start -->
### `app-code-editor`

Class `GraphCodeEditorHostComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `ariaLabel` | `string` | `'Code editor'` | no |
| `code` | `string` | `''` | no |
| `height` | `string` | `''` | no |
| `minHeight` | `string` | `''` | no |
| `mode` | `'formula' \| 'code'` | `'code'` | no |
| `placeholder` | `string` | `''` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `codeChange` | `string` |

<!-- api:end -->

## More

See the [feature host README](../../../src/diagrams/components/graph/components/feature-host/README.md).
