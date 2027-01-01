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
  - selector: app-graph-node-view
    internal: true
---

# graph-node-editing

## Internal parts

All selectors here are editor surfaces rendered by a parent, never placed by a screen author.

- `app-graph-node-view` is the three-column node details view (flat input | raised node settings | flat output) `app-graph-renderer` projects inside a headless `ngx-decaf-dialog` (size full) when `graphInspection.dialogNodeId()` is set (double-click / Enter on a member node or boundary badge; the switch node keeps its cases modal before it has run); it owns ONE header (node icon, name, status, Docs link when the node has a description, pin/run/retry/disable/delete icon actions with tooltips and close) and no footer, shows Parameters/Settings tabs (kit tab contract: ARIA tablist/tab/tabpanel, ArrowLeft/Right, Home/End, Enter/Space) with Execute step on the tab bar right and Docs from the header link, renders small centered empty states with an existing action, resizes/moves its center column by pointer or keyboard on `role="separator"` handles (the grabbed edge follows the pointer, dragging outward grows the center column; the `|||` drag tab sits on the header's bottom line and rises into it; hover/focus/drag paints only the active column hairline in the primary colour), center hairlines reach the header bottom border, persists widths per pane type in `localStorage`, stacks below 900px, and reuses the flat inline editor, workflow-input editor and I/O viewer. It never imports the dialog and does not replace `app-graph-node-inspection`. Errors show only in the Output column: a failed node result renders the I/O viewer's kit danger alert (name, message, full preformatted stack), and a debug failure with no node result (unreachable backend, HTTP error from `GraphNodeExecutionService.lastError`) renders the same alert when `lastErrorNodeId` matches the open dialog node and the payload has no error of its own; a later run clears it and another node's failure never appears. There is no debug-error banner between the header and the columns (the header error bar is the pin failure only).
- `app-graph-node-inline-editor` is the CRUD center pane of `app-graph-node-inspection` and of the `app-graph-node-view` Parameters tab; it emits `savedEvent` with a `GraphNodeEditResult` patch and `cancelledEvent`. Its `flat` input (default `false`; the node details dialog passes `true`) drops the repeated node title for a compact Save/Cancel row and passes the flat look to the port fields. Each manifest property renders once: a manifest parameter whose id matches a rendered input port appears only as the port field (code editor, port conversion, value/expression modes), and `Parameters` lists only parameters without a port field; a hidden parameter copy of a shared id never commits — the port edit writes both `inputBindings[id]` and `parameters[id]` (literal/expression/template), and initialisation shows the value the executor reads (a literal/expression binding wins over a persisted template or plain parameter copy). Emptying a literal port writes an explicit empty literal binding and marks `parameters[id]` with the `null` delete sentinel that `node.update` removes, so the cleared value stays empty on reopen and the executor never reads the old value; the code node's `metadata.defaultCode` prefill applies only when the instance carries neither a binding nor a parameter copy for `code`. Its port fields and condition editor are created anew for each node (tracked by node id), and the condition editor exists only for `core.flow.if`, `core.loop.while` and `core.loop.until`, so changing node in the split view never shows or saves the previous node's state.
- `app-graph-workflow-input-editor` is the boundary-node CRUD pane of `app-graph-node-inspection` and `app-graph-node-view`, bound to the renderer's shared workflow-input `FormGroup`.
- `app-graph-node-edit-modal` is opened through `ModalController` by the node template for a pre-run switch node; its dismiss data is the `GraphNodeEditResult` patch. Clearing a literal port follows the same empty-binding plus `null` parameter-delete path as the inline editor.
- `app-graph-switch-edit-modal` is opened through `ModalController` for `core.flow.switch` nodes; its dismiss data is the `GraphSwitchEditResult` patch.
- `app-graph-condition-editor` is embedded by the edit modal, the switch modal and the inline editor for graphical or code conditions.
- `app-graph-port-field` edits one node port (value modes, preview, output split) and is embedded by the edit modal and the inline editor; it hosts the code-editor and model-builder feature hosts. Its `flat` input (default `false`) renders a borderless field row whose mode chips show on hover or focus and stay keyboard reachable; the node details dialog passes `true`.

## API

<!-- api:start -->
### `app-graph-node-inline-editor`

Class `GraphNodeInlineEditorComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `codeEditorHeight` | `string` | `''` | no |
| `codeEditorMinHeight` | `string` | `''` | no |
| `flat` | `boolean` | `false` | no |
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
| `codeEditorHeight` | `string` | `''` | no |
| `codeEditorMinHeight` | `string` | `''` | no |
| `field` | `GraphPortFieldConfig` | — | no |
| `flat` | `boolean` | `false` | no |
| `previewContext` | `GraphPreviewContext \| null` | `null` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `fieldChange` | `GraphPortFieldChange` |
| `fieldModeChangeEvent` | `GraphPortFieldModeChange` |

### `app-graph-node-view`

Class `GraphNodeViewComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `runState` | `GraphInspectionRunState` | `'idle'` | no |
| `validationIssues` | `GraphRunValidationIssue[]` | `[]` | no |
| `workflowInputFields` | `WorkflowInputFieldDefinition[]` | `[]` | no |
| `workflowInputForm` | `FormGroup \| null` | `null` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `retryEvent` | `void` |

<!-- api:end -->

## More

See the [graph parts README](../../../src/diagrams/components/graph/README.md).
