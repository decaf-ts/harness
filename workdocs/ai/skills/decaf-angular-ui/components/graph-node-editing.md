---
components:
  - selector: app-graph-node-inline-editor
    internal: true
  - selector: app-graph-workflow-input-editor
    internal: true
  - selector: app-graph-node-edit-modal
    internal: true
  - selector: app-graph-switch-edit-modal
    internal: true
  - selector: app-graph-condition-editor
    internal: true
  - selector: app-graph-port-field
    internal: true
---

# graph-node-editing

## Internal parts

All selectors here are editor surfaces rendered by a parent, never placed by a screen author.

- `app-graph-node-inline-editor` is the CRUD center pane of `app-graph-node-inspection`; it emits `savedEvent` with a `GraphNodeEditResult` patch and `cancelledEvent`. Its port fields and condition editor are created anew for each node (tracked by node id), and the condition editor exists only for `core.flow.if`, `core.loop.while` and `core.loop.until`, so changing node in the split view never shows or saves the previous node's state.
- `app-graph-workflow-input-editor` is the boundary-node CRUD pane of `app-graph-node-inspection`, bound to the renderer's shared workflow-input `FormGroup`.
- `app-graph-node-edit-modal` is opened through `ModalController` by the node template for a pre-run switch node; its dismiss data is the `GraphNodeEditResult` patch.
- `app-graph-switch-edit-modal` is opened through `ModalController` for `core.flow.switch` nodes; its dismiss data is the `GraphSwitchEditResult` patch.
- `app-graph-condition-editor` is embedded by the edit modal, the switch modal and the inline editor for graphical or code conditions.
- `app-graph-port-field` edits one node port (value modes, preview, output split) and is embedded by the edit modal and the inline editor; it hosts the code-editor and model-builder feature hosts.

## API

<!-- api:start -->
### `app-graph-node-inline-editor`

Class `GraphNodeInlineEditorComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `nodeData` | `GraphDemoNodeData \| GraphRendererNodeData \| null` | `null` | no |
| `nodeId` | `string` | `''` | no |
| `nodeInstance` | `GraphNodeInstance \| null` | `null` | no |
| `parameterDefs` | `GraphParameterDefinition[]` | `[]` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `cancelledEvent` | `void` |
| `savedEvent` | `GraphNodeEditResult` |

### `app-graph-workflow-input-editor`

Class `GraphWorkflowInputEditorComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `field` | `WorkflowInputFieldDefinition \| null` | `null` | no |
| `form` | `FormGroup \| null` | `null` | no |
| `role` | `'input' \| 'output'` | `'input'` | no |
| `value` | `unknown` | `undefined` | no |

### `app-graph-node-edit-modal`

Class `GraphNodeEditModalComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `degraded` | `boolean` | `false` | no |
| `degradedReason` | `string` | `''` | no |
| `nodeData` | `(GraphDemoNodeData \| GraphRendererNodeData) \| null` | `null` | no |
| `nodeId` | `string` | `''` | no |
| `nodeInstance` | `GraphNodeInstance \| null` | `null` | no |
| `nodeTitle` | `string` | `''` | no |
| `parameterDefs` | `GraphParameterDefinition[]` | `[]` | no |

### `app-graph-switch-edit-modal`

Class `GraphSwitchEditModalComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `initialSwitchMetadata` | `SwitchNodeMetadata` | — | no |
| `inputProperties` | `string[]` | `[]` | no |
| `nodeId` | `string` | `''` | no |
| `nodeTitle` | `string` | `''` | no |

### `app-graph-condition-editor`

Class `GraphConditionEditorComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `condition` | `SwitchCaseCondition \| null` | `null` | no |
| `inputProperties` | `string[]` | `[]` | no |
| `portAvailable` | `boolean` | `false` | no |
| `portDelegated` | `boolean` | — | no |
| `previewContext` | `GraphPreviewContext \| null` | `null` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `conditionChange` | `GraphConditionEditorChange` |
| `portDelegatedChange` | `boolean` |

### `app-graph-port-field`

Class `GraphPortFieldComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `field` | `GraphPortFieldConfig` | — | no |
| `previewContext` | `GraphPreviewContext \| null` | `null` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `fieldChange` | `GraphPortFieldChange` |
| `fieldModeChangeEvent` | `GraphPortFieldModeChange` |

<!-- api:end -->

## More

See the [graph parts README](../../../src/diagrams/components/graph/README.md).
