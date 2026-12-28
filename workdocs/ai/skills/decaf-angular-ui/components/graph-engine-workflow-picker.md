---
components:
  - selector: app-graph-engine-workflow-picker
    intent: Modal picker that lists the served engines and their workflows and emits the selected workflow with its canonical document.
    triggers: [seletor de workflow do engine, escolher workflow, engine workflow picker, pick workflow]
    notFor:
      - when: starting from a built-in starter template
        use: ngx-decaf-graph-templates-gallery
---

# graph-engine-workflow-picker

## Example

```html
<app-graph-engine-workflow-picker
  [open]="pickerOpen()"
  (workflowSelectedEvent)="loadWorkflow($event)"
  (dismissEvent)="pickerOpen.set(false)"
/>
```

## Common mistakes

- Setting `open` and expecting data to load: `open` only shows the dialog; call `openAndLoad()` to fetch the manifest and the selected engine's workflows.
- Expecting the picker to close on selection: it emits `workflowSelectedEvent` and leaves dismissal to the host.
- Omitting the capability service: it reads `GraphEngineCapabilityService` from injection, so the engine manifest source must be configured.

## Accessibility

**Built in:** The dialog is `role="dialog"` with `aria-modal="true"` and a translated label, the close button is labelled, load failures render as `role="alert"`, and each Run button carries `aria-disabled`, `aria-label` and a title explaining blocks.
**You must provide:** the `graph.engines.picker.*` translation keys, the `openAndLoad()` call on open, handlers for selection and dismissal, and focus management since the dialog does not move or trap focus.

## API

<!-- api:start -->
### `app-graph-engine-workflow-picker`

Class `GraphEngineWorkflowPickerComponent` · entry `@decaf-ts/for-angular/diagrams`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `open` | `boolean` | `false` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `dismissEvent` | `void` |
| `workflowSelectedEvent` | `GraphEngineWorkflowSelection` |

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/graph-engine-workflow-picker/README.md).
