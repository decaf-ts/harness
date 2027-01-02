---
components:
  - selector: ngx-decaf-graph-sidebar-menu
    intent: Collapsible graph page sidebar rail with add, search and toggle actions and overview, templates, insights, help and settings entries.
    triggers: [menu lateral do grafo, sidebar do grafo, graph sidebar, workflow sidebar]
    notFor:
      - when: the application primary navigation menu
        use: ngx-decaf-menu
---

# graph-sidebar-menu

## Example

```html
<ngx-decaf-graph-sidebar-menu
  [collapsed]="collapsed()"
  (collapsedChange)="collapsed.set($event)"
  (actionSelectedEvent)="onAction($event)"
/>
```

## Common mistakes

- Listening for item clicks with `(actionSelectedEvent)`: it only fires for the top `add` and `search` actions; sidebar items (`overview`, `chat`, `templates`, `insights`, `help`, `settings`) update a local signal and log, emitting nothing.
- Treating `collapsed` as a model: change it through `collapsedChange`, since the host owns the state.
- Styling the icons with `ti ti-*` webfont classes: the webfont is not loaded; icons render through the kit `ngx-decaf-icon` with names that exist in `src/assets/icons-sprites.svg`.

## Accessibility

**Built in:** Every button has an `aria-label` and title, the primary and secondary groups are labelled `<nav>` landmarks, the expanded/collapsed state changes the visible text, and icons render through the kit `ngx-decaf-icon` (decorative, `aria-hidden`).
**You must provide:** navigation handling for the sidebar items, translated labels (the current labels are static English), and a visible focus style.

## API

<!-- api:start -->
### `ngx-decaf-graph-sidebar-menu`

Class `GraphSidebarMenuComponent` · entry `@decaf-ts/for-angular/diagrams`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `collapsed` | `boolean` | `true` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `actionSelectedEvent` | `GraphSidebarActionId` |
| `collapsedChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/sidebar-menu/README.md).
