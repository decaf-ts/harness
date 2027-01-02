---
components:
  - selector: app-graph-canvas-rail
    intent: Floating right-side canvas rail with add node, search, sticky note, inspector panel and assistant controls.
    triggers: [rail do canvas, barra lateral do grafo, ferramentas do canvas, canvas rail, graph rail, right rail, canvas tools]
    notFor:
      - when: the bottom-left Fit/Zoom controls are needed
        use: app-graph-canvas-dock
      - when: the whole workflow editor canvas is needed
        use: app-graph-renderer
---

# graph-canvas-rail

## Example

```html
<app-graph-canvas-rail
  [canEdit]="canEditWorkflow()"
  [panelOpen]="dockOpen()"
  [paletteOpen]="paletteOpen()"
  (addNodeEvent)="togglePalette()"
  (searchEvent)="openPalette('commands')"
  (addNoteEvent)="addStickyNote()"
  (panelToggleEvent)="handleDockPanelToggle()"
/>
```

## Common mistakes

- Treating the rail as the owner of the palette, note or dock state: the component only emits intents; the host (`app-graph-renderer`) owns the state.
- Placing the rail outside `<app-graph-renderer>`: it is positioned for the top-right of the canvas and receives its top offset from the renderer.
- Expecting the assistant control to act: it is rendered disabled until a chat surface is wired.
- Looking for the old top-centre add-palette pill: it was removed; the rail's add-node and search buttons are the canvas's entry surface for the palette.

## Accessibility

**Built in:** every icon-only button carries a translated `aria-label` and a kit tooltip (`ngx-decaf-tooltip`, `limit: 0`), the add-node and panel controls expose `aria-expanded`, disabled controls use the native `disabled` property, icons are `aria-hidden`, and the group is named "Canvas tools".
**You must provide:** the graph i18n keys under `graph.editor.rail.*`, handlers for the emitted events, and the updated `panelOpen`/`paletteOpen` state so `aria-expanded` matches the open panels.

## API

<!-- api:start -->
### `app-graph-canvas-rail`

Class `GraphCanvasRailComponent` · entry `@decaf-ts/for-angular/diagrams`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `canEdit` | `boolean` | `true` | no |
| `paletteOpen` | `boolean` | `false` | no |
| `panelOpen` | `boolean` | `false` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `addNodeEvent` | `void` |
| `addNoteEvent` | `void` |
| `panelToggleEvent` | `void` |
| `searchEvent` | `void` |

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/graph-canvas-rail/README.md).
