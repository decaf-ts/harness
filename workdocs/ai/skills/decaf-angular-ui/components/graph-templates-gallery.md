---
components:
  - selector: ngx-decaf-graph-templates-gallery
    intent: Modal dialog listing starter workflow templates with a JSON import action.
    triggers: [galeria de templates, templates de workflow, iniciar por template, graph templates, workflow templates]
    notFor:
      - when: choosing a workflow from a served engine manifest
        use: app-graph-engine-workflow-picker
---

# graph-templates-gallery

## Example

```html
<ngx-decaf-graph-templates-gallery
  [open]="galleryOpen()"
  (templateSelectedEvent)="useTemplate($event)"
  (importRequestedEvent)="openImport()"
  (dismissedEvent)="galleryOpen.set(false)"
/>
```

## Common mistakes

- Expecting the gallery to load the chosen template: it only emits the selected `GraphWorkflowTemplate`; the host applies it to the document store (the headerbar does this).
- Assuming focus moves into the dialog: no focus management is implemented, so the host must focus the dialog and restore focus on close.

## Accessibility

**Built in:** The dialog is `role="dialog"` with `aria-modal="true"` and a title label, the backdrop and close buttons are labelled, each template action's `aria-label` combines the template name and description, and Escape dismisses when open.
**You must provide:** initial focus, a focus trap and focus return to the opener, plus the handlers for template selection, import and dismissal.

## API

<!-- api:start -->
### `ngx-decaf-graph-templates-gallery`

Class `GraphTemplatesGalleryComponent` · entry `@decaf-ts/for-angular/diagrams`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `open` | `boolean` | `false` | no |
| `templates` | `readonly GraphWorkflowTemplate[]` | `GRAPH_WORKFLOW_TEMPLATES` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `dismissedEvent` | `void` |
| `importRequestedEvent` | `void` |
| `templateSelectedEvent` | `GraphWorkflowTemplate` |

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/graph-templates-gallery/README.md).
