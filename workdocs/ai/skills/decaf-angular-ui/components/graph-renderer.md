---
components:
  - selector: app-graph-renderer
    intent: Canvas editor that renders a workflow document as nodes and edges and hosts the node inspection, run logs and projected toolbar.
    triggers: [editor de workflow, canvas de grafo, grafo do workflow, editor de grafo, workflow canvas, graph editor]
    notFor:
      - when: editing a Decaf model definition instead of a workflow graph
        use: ngx-decaf-model-builder
  - selector: app-graph-node-template
    internal: true
  - selector: app-graph-boundary-node-template
    internal: true
  - selector: app-graph-ghost-node-template
    internal: true
  - selector: ngx-decaf-graph-edge-template
    internal: true
  - selector: app-graph-logs-widget
    internal: true
  - selector: app-graph-node-inspection
    internal: true
  - selector: app-graph-io-viewer
    internal: true
---

# graph-renderer

## Example

```html
<app-graph-renderer
  [graphRoot]="workflow()"
  [availableNodes]="nodes()"
  [outputs]="lastResult()"
  [runResultState]="runState()"
  [runFailed]="failed()"
  [runError]="error()"
  [validationIssues]="issues()"
  (nodeDragEndedEvent)="markDirty()"
  (edgeDrawnEvent)="markDirty()"
  (elementsRemovedEvent)="markDirty()"
  (retryRunResultEvent)="reloadRun()"
>
  <app-graph-toolbar graphFloatingControls [workflowId]="workflowId()" (runWorkflowEvent)="run()" />
</app-graph-renderer>
```

## Common mistakes

- Placing `<app-graph-toolbar>` beside the renderer instead of inside it with the `graphFloatingControls` attribute; the renderer only projects `[graphFloatingControls]` content.
- Forgetting to load `@decaf-ts/for-angular/diagrams/assets/theme/graph-theme.scss` globally, so the `--gx-*` palette and sizing tokens do not resolve.
- Expecting the renderer to save or run by itself: its outputs are notifications and the host decides whether to persist.

## Accessibility

**Built in:** The palette is a dialog with labelled searchbox and buttons, the validation banner and run-failure banner use `role="alert"` with live regions, the annotations group is labelled, and canvas shortcuts are served by `GraphKeyboardShortcutsService`.
**You must provide:** translated node and port labels in the manifests, the global graph theme stylesheet, and handlers that persist or run and announce the new status.

## Internal parts

- `app-graph-node-template`, `app-graph-boundary-node-template` and `app-graph-ghost-node-template` are `ng-diagram` node templates registered by the renderer, never placed directly.
- `ngx-decaf-graph-edge-template` is the edge template registered by the renderer; it only mirrors run state onto the edge.
- `app-graph-logs-widget` is the docked run console the renderer mounts in its template.
- `app-graph-node-inspection` is the split-view editor the renderer opens on a node; `app-graph-io-viewer` renders its input and output panes.

## API

<!-- api:start -->
### `app-graph-renderer`

Class `GraphRendererComponent` · entry `@decaf-ts/for-angular/diagrams`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `availableNodes` | `GraphNodeManifest[]` | `[]` | no |
| `graphRoot` | `unknown` | — | yes |
| `outputs` | `Record<string, unknown> \| null` | `null` | no |
| `runError` | `string \| null` | `null` | no |
| `runFailed` | `boolean` | `false` | no |
| `runResultState` | `GraphInspectionRunState` | `'idle'` | no |
| `validationIssues` | `GraphRunValidationIssue[]` | `[]` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `edgeDrawnEvent` | `void` |
| `elementsRemovedEvent` | `void` |
| `nodeDragEndedEvent` | `void` |
| `retryRunResultEvent` | `void` |

### `app-graph-node-template`

Class `GraphNodeTemplateComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `node` | `Node<GraphDemoNodeData>` | — | yes |

### `app-graph-boundary-node-template`

Class `GraphBoundaryNodeTemplateComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `node` | `Node<GraphBoundaryNodeData>` | — | yes |

### `app-graph-ghost-node-template`

Class `GraphGhostNodeTemplateComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `node` | `Node<GraphRendererNodeData>` | — | yes |

### `ngx-decaf-graph-edge-template`

Class `GraphEdgeTemplateComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `edge` | `Edge` | — | yes |

### `app-graph-logs-widget`

Class `GraphLogsWidgetComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

No inputs or outputs.

### `app-graph-node-inspection`

Class `GraphNodeInspectionComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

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

### `app-graph-io-viewer`

Class `GraphIoViewerComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `error` | `{ name?: string; message?: string; stack?: string } \| null \| undefined` | `null` | no |
| `field` | `GraphIoViewerField` | `'inputs'` | no |
| `nodeId` | `string` | `''` | no |
| `runId` | `string` | `''` | no |
| `title` | `string` | `''` | no |
| `value` | `unknown` | `undefined` | no |

<!-- api:end -->

## More

See the [diagrams entry README](../../../src/diagrams/README.md).
