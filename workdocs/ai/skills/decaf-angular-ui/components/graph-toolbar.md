---
components:
  - selector: app-graph-toolbar
    intent: Floating control bar for the graph canvas with undo/redo, arrange, node expansion and centered Start/Cancel run actions.
    triggers: [barra de ferramentas do grafo, controles do grafo, toolbar do workflow, graph toolbar, workflow toolbar, auto-arrange, arrange nodes]
    notFor:
      - when: a title bar with workflow name, tabs and import/export actions
        use: ngx-decaf-graph-headerbar
---

# graph-toolbar

## Example

```html
<app-graph-renderer [graphRoot]="workflow()">
  <app-graph-toolbar
    graphFloatingControls
    [workflowId]="workflowId()"
    [canRun]="canRun()"
    [isRunning]="isRunning()"
    [invalid]="invalid()"
    [validationIssues]="issues()"
    (runWorkflowEvent)="run()"
    (cancelWorkflowEvent)="cancel()"
    (restoreSnapshotEvent)="restore($event)"
    (arrangeWorkflowEvent)="onArrangeWorkflow()"
  />
</app-graph-renderer>
```

## Common mistakes

- Rendering the toolbar outside `<app-graph-renderer>`; it is designed for the renderer's `graphFloatingControls` projection.
- Treating run, cancel or arrange as built-in actions: the toolbar only emits events; the page owns persistence, the run client and the arrange history/autosave entry.

## Accessibility

**Built in:** Every control carries its own `aria-label` and title, disabled controls use the native `disabled` property, Run/Arrange expose an explanatory `title`, and icons are `aria-hidden` (kit icon default). Fit and zoom live in `app-graph-canvas-dock`. Save and its Auto-save switch live in the graph page's top row.
**You must provide:** a valid `workflowId`, the graph services injected by the toolbar (history, autosave, capabilities, canvas controls), and the handlers for the emitted events.

## API

<!-- api:start -->
### `app-graph-toolbar`

Class `GraphToolbarComponent` · entry `@decaf-ts/for-angular/diagrams`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `canRun` | `boolean` | `true` | no |
| `hasRun` | `boolean` | `false` | no |
| `invalid` | `boolean` | `false` | no |
| `isRunning` | `boolean` | `false` | no |
| `validationIssues` | `GraphValidationIssue[]` | `[]` | no |
| `workflowId` | `string` | — | yes |
| `workflowRunnable` | `boolean` | `true` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `arrangeWorkflowEvent` | `void` |
| `cancelWorkflowEvent` | `void` |
| `editWorkflowEvent` | `void` |
| `restoreSnapshotEvent` | `GraphToolbarRestoreSnapshot` |
| `runWorkflowEvent` | `void` |

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/graph-toolbar/README.md).
