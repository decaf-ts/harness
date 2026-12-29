---
components:
  - selector: ngx-decaf-graph-headerbar
    intent: Graph editor header bar with project and workflow name, tags, editor tabs and import, export and template actions.
    triggers: [barra de topo do grafo, cabeçalho do workflow, graph headerbar, workflow header]
    notFor:
      - when: a general application page header
        use: ngx-decaf-header
---

# graph-headerbar

## Example

```html
<ngx-decaf-graph-headerbar
  [projectName]="'Personal'"
  [workflowName]="name()"
  (documentImportedEvent)="onImported($event)"
  (documentExportedEvent)="onExported($event)"
  (templatesRequestedEvent)="onTemplates()"
  (versionHistoryRequestedEvent)="openHistory()"
/>
```

## Common mistakes

- Expecting a tab-change output: the Editor, Executions and Evaluations tabs only update a local signal and emit nothing.
- Expecting the version history button always: it renders only when the selected engine advertises versioning.
- Handling import/export yourself when the headerbar already runs the transfer service against `GraphWorkflowDocumentStore` and only notifies through its outputs.

## Accessibility

**Built in:** Icon buttons and the tag controls carry `aria-label`s, the hidden file input is `tabindex="-1"` and `aria-hidden`, the inline name and tag editors accept Enter and Escape, and a transfer error renders as `role="alert"`.
**You must provide:** translated action and tab labels through the graph translate keys, a tab semantics announcement if the header tabs are used as navigation, and the handlers for imported, exported and history requests.

## API

<!-- api:start -->
### `ngx-decaf-graph-headerbar`

Class `GraphHeaderbarComponent` · entry `@decaf-ts/for-angular/diagrams`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `projectName` | `string` | `'Personal'` | no |
| `workflowName` | `string` | `'My workflow 2'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `documentExportedEvent` | `{ filename: string; json: string }` |
| `documentImportedEvent` | `GraphWorkflowDocument` |
| `templatesRequestedEvent` | `void` |
| `versionHistoryRequestedEvent` | `void` |

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/graph-headerbar/README.md).
