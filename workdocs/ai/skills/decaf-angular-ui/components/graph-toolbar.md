---
components:
  - selector: app-graph-toolbar
    intent: Floating control bar for the graph canvas with undo/redo, zoom, arrange, save and run actions.
    triggers: [barra de ferramentas do grafo, controles do grafo, toolbar do workflow, graph toolbar, workflow toolbar]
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
    (saveWorkflowEvent)="save()"
    (cancelWorkflowEvent)="cancel()"
    (restoreSnapshotEvent)="restore($event)"
  />
</app-graph-renderer>
```

## Common mistakes

- Rendering the toolbar outside `<app-graph-renderer>`; it is designed for the renderer's `graphFloatingControls` projection.
- Treating run, save or cancel as built-in actions: the toolbar only emits events; the page owns persistence and the run client.

## Accessibility

**Built in:** Every control carries its own `aria-label` and title, the zoom level is a live `role="status"`, the save menu exposes `aria-haspopup`/`aria-expanded` and menu roles, and disabled Run/Save carry `aria-disabled` plus an explanatory title.
**You must provide:** a valid `workflowId`, the graph services injected by the toolbar (history, save, autosave, capabilities, canvas controls), and the handlers for the emitted events.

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
| `saveWorkflowEvent` | `void` |

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/graph-toolbar/README.md).
