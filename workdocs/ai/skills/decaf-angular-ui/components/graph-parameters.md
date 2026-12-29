---
components:
  - selector: app-graph-parameter-field
    internal: true
  - selector: app-graph-boolean-parameter
    internal: true
  - selector: app-graph-code-parameter
    internal: true
  - selector: app-graph-collection-parameter
    internal: true
  - selector: app-graph-credential-parameter
    internal: true
  - selector: app-graph-expression-parameter
    internal: true
  - selector: app-graph-generic-parameter
    internal: true
  - selector: app-graph-hidden-parameter
    internal: true
  - selector: app-graph-notice-parameter
    internal: true
  - selector: app-graph-number-parameter
    internal: true
  - selector: app-graph-object-parameter
    internal: true
  - selector: app-graph-options-parameter
    internal: true
  - selector: app-graph-resource-locator-parameter
    internal: true
  - selector: app-graph-text-parameter
    internal: true
---

# graph-parameters

## Internal parts

Schema-driven parameter renderers are mounted only by `GraphParameterFieldComponent` through `GraphParameterRendererRegistry`; a screen author never places one directly.

- `app-graph-parameter-field` is the dispatcher the edit surfaces use: it renders the label, description and first error, then mounts the renderer registered for the parameter type and forwards `valueChange` and `errorChangeEvent`.
- `app-graph-boolean-parameter`, `app-graph-code-parameter`, `app-graph-credential-parameter`, `app-graph-expression-parameter`, `app-graph-generic-parameter`, `app-graph-hidden-parameter`, `app-graph-notice-parameter`, `app-graph-number-parameter`, `app-graph-options-parameter`, `app-graph-resource-locator-parameter` and `app-graph-text-parameter` render one schema type each; `hidden` renders nothing and `notice` renders read-only `ion-note` text.
- `app-graph-collection-parameter` and `app-graph-object-parameter` recurse through `app-graph-parameter-field` for their item and property rows.
- All renderers share inputs `parameter` (required), `value`, `disabled`, `context` and outputs `valueChange`, `errorChangeEvent`.

## API

<!-- api:start -->
### `app-graph-parameter-field`

Class `GraphParameterFieldComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-boolean-parameter`

Class `GraphBooleanParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-code-parameter`

Class `GraphCodeParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-collection-parameter`

Class `GraphCollectionParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-credential-parameter`

Class `GraphCredentialParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-expression-parameter`

Class `GraphExpressionParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-generic-parameter`

Class `GraphGenericParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-hidden-parameter`

Class `GraphHiddenParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-notice-parameter`

Class `GraphNoticeParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-number-parameter`

Class `GraphNumberParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-object-parameter`

Class `GraphObjectParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-options-parameter`

Class `GraphOptionsParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-resource-locator-parameter`

Class `GraphResourceLocatorParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

### `app-graph-text-parameter`

Class `GraphTextParameterComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `context` | `GraphParameterFormContext \| undefined` | — | no |
| `disabled` | `boolean` | `false` | no |
| `parameter` | `GraphParameterDefinition` | — | yes |
| `value` | `GraphJsonValue \| undefined` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChangeEvent` | `GraphParameterValueIssue[]` |
| `valueChange` | `GraphJsonValue \| undefined` |

<!-- api:end -->

## More

See the [graph parts README](../../../src/diagrams/components/graph/README.md).
