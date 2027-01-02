---
components:
  - selector: ngx-decaf-menu
    intent: Route-driven sidebar navigation menu with dropdowns, a collapsed rail and a sticky footer.
    triggers: [menu de navegação, barra lateral de navegação, sidebar navigation menu, navigation sidebar]
    notFor:
      - when: an Ionic drawer or split-pane menu is needed
        use: ngx-decaf-imenu
      - when: a small action popover is needed
        use: ngx-decaf-dropdown
      - when: a right-click menu with data rows, submenus or search is needed
        use: ngx-decaf-context-menu
---

# menu

## Example

```html
<ngx-decaf-menu
  [items]="menuItems"
  [(collapsed)]="isCollapsed"
  [(fixed)]="isPinned"
  [filterHandler]="routeFilter"
  (navigateEvent)="onNavigate($event)"
>
  <div menuHeader>App</div>
  <div menuTop>Search</div>
  <!-- menuMain, when given, replaces the item list -->
  <div menuFooter>Versão 1</div>
</ngx-decaf-menu>
```

## Common mistakes

- `menuTop` content sits above the item list and never hides it (with `menuMain` given, both render, `menuTop` first); arrow keys skip it.
- `menuMain` content replaces the item list inside the scrolling `<nav>` (header and footer stay); an `@if` that is off keeps the list. Arrow keys skip it and the collapsed rail does not restyle it.
- A standalone menu does not read `provideDecafMenu` configuration; bind `buildHandler`/`filterHandler`/`refreshHandler` directly (the shell does the binding).
- Explicit `items` bypass the route build pipeline entirely.
- Handler changes rebuild the tree only after init and only while `items` is unset.
- Menu items flagged `footer: true` lift into the sticky footer; projected `menuFooter` replaces the fallback item list.
- No window resize listener exists; viewport awareness is the `matchMedia` effect on `breakpoint`.
- The menu has no `ion-*` elements or Ionic imports.
- In the collapsed rail an item without an icon shows the fallback `ti-file`; open menus render no icon for it.
- Colours come from `--dcf-menu-background`, `--dcf-menu-text`, `--dcf-menu-hover`, `--dcf-menu-active` on any ancestor; the open width from `--dcf-sidebar-width-expanded`. This component keeps its own 90px rail; see the README `## Tokens`.

## Accessibility

**Built in:** `<nav>` with translated `component.menu.main_navigation` label; active leaf carries `aria-current="page"`; dropdowns use `aria-expanded`/`aria-controls`; Arrow/Home/End/Escape keyboard navigation across main and footer; collapse button has `aria-pressed` and a translated label; focus rings and motion-reduce classes.
**You must provide:** menu route data or `items`, translated labels/icons, `breakpoint`, and `filterHandler` when routes must be filtered.

## API

<!-- api:start -->
### `ngx-decaf-menu`

Class `DcfMenuComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `breakpoint` | `number` | `1200` | no |
| `buildHandler` | `MenuBuildHandler \| undefined` | `undefined` | no |
| `className` | `string` | `''` | no |
| `collapsed` | `boolean` | `false` | no |
| `collapsible` | `boolean` | `true` | no |
| `filterHandler` | `MenuFilterHandler \| undefined` | `undefined` | no |
| `fixed` | `boolean` | `false` | no |
| `fixedOnly` | `boolean` | `false` | no |
| `items` | `IDcfMenuItem[] \| undefined` | `undefined` | no |
| `refreshHandler` | `MenuRefreshHandler \| undefined` | `undefined` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<IMenuTheme>` | — | no |
| `uid` | `string` | `''` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `collapsedChange` | `boolean` |
| `fixedChange` | `boolean` |
| `navigateEvent` | `IDcfMenuItem` |
| `refreshingChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/menu/README.md).
