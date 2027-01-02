---
components:
  - selector: app-graph-canvas-dock
    intent: Floating bottom-left canvas control group with Fit, Zoom in and Zoom out actions.
    triggers: [dock do canvas, controles do canvas, zoom do grafo, fit do grafo, canvas dock, canvas controls, graph zoom, fit to view]
    notFor:
      - when: the toolbar actions (undo/redo, arrange, run, expand/collapse) are needed
        use: app-graph-toolbar
      - when: the whole workflow editor canvas is needed
        use: app-graph-renderer
---

# graph-canvas-dock

## Example

```html
<app-graph-canvas-dock />
```

## Common mistakes

- Placing the dock outside the canvas or at the bottom-right: it is positioned for the bottom-left of `app-graph-renderer`, above the run console and clear of the minimap.
- Looking for Arrange on the dock: Arrange restored to `app-graph-toolbar`; the dock only drives Fit and zoom.

## Accessibility

**Built in:** every icon-only button carries an `aria-label` and a kit tooltip (`ngx-decaf-tooltip`, `limit: 0`), zoom bounds use the native `disabled` property, icons are `aria-hidden`, and the group is named "Canvas controls".
**You must provide:** the canvas control service (provided by `app-graph-renderer`).

## API

<!-- api:start -->
### `app-graph-canvas-dock`

Class `GraphCanvasDockComponent` · entry `@decaf-ts/for-angular/diagrams`.

No inputs or outputs.

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/graph-canvas-dock/README.md).
