---
components:
  - selector: ngx-decaf-imenu
    intent: Ionic `ion-menu` variant of the navigation sidebar with drawer, reveal and push modes.
    triggers: [menu lateral ionic, gaveta de navegação ionic, ionic side menu, mobile navigation drawer]
    notFor:
      - when: a pure Tailwind sidebar without Ionic is needed
        use: ngx-decaf-menu
      - when: a filter or details side panel is needed
        use: ngx-decaf-offcanvas
---

# imenu

## Example

```html
<ion-split-pane contentId="main-content">
  <ngx-decaf-imenu
    contentId="main-content"
    [(collapsed)]="isCollapsed"
    [(fixed)]="isPinned"
    [items]="menuItems"
    type="overlay"
    side="start"
    (navigateEvent)="onNavigate($event)"
  />
  <div id="main-content">Conteúdo</div>
</ion-split-pane>
```

## Common mistakes

- `menuTop` content sits above the item list and never hides it (with `menuMain` given, both render, `menuTop` first); arrow keys skip it.
- Opened by hover, the menu stays open while a `:focus-visible` element (a text box, keyboard focus) is inside; a mouse click on an item does not hold it.
- `menuMain` content replaces the item list (footer items stay); an `@if` that is off keeps the list. It sits inside the scrolling `<nav>`; arrow keys skip it and the collapsed rail does not restyle it (read `NgxMenuService.collapsed()` / `fixed()`).
- `contentId` must point at the main content element; the instance `uid` wins over it in the template binding when set.
- Parent-declared signal inputs (`collapsed`, `fixed`, `items`, `filterHandler`, `refreshing`) are redeclared on purpose so template bindings survive.
- Never close the `ion-menu` on the desktop pane; controller `close` calls are gated by the breakpoint match.
- The pane effect opens with `open(false)` so the desktop pane never slides in on load.
- `toggleExpanded` below the breakpoint only toggles the drawer and never touches `collapsed`/`fixed`.
- `hoverable` defaults to `true`; `false` leaves only open and closed, with no expansion on hover or focus, and starts open (button icon points left open, right closed). A saved closed choice is restored after a reload and on the way back from the drawer.
- Colours come from `--dcf-menu-background`, `--dcf-menu-text`, `--dcf-menu-hover`, `--dcf-menu-active` (any ancestor); widths from `--dcf-sidebar-width-expanded` (240px open), `--dcf-sidebar-width` (48px rail) and `--dcf-sidebar-width-mobile` (288px drawer) set on `:root` or above the split pane (the page margin reads them). `glassEffect` shows glass only on the collapsed menu opened over the page by hover or focus; docked it is flat and opaque. In the shell inset mode (`ShellModel.inset`) the docked menu takes `--dcf-shell-inset-frame-color` unless `--dcf-menu-background` is set and drops its vertical edge.
- `borders` defaults to `all`; with `collapseButtonPosition` `inline` `all` resolves to `bottom` only (explicit `top` kept). The vertical edge always stays, except in the shell inset mode.
- `collapseButtonPosition` defaults to `inline` (icon-only button on the logo row; in the rail it stays hidden behind the logo and comes in as the menu opens, or on keyboard focus; pointer hover reveals it only when `hoverable` is false); use `below` for the stacked labelled button under the logo.
- In the collapsed rail an item without an icon shows the fallback `ti-file`; open menus render no icon for it.

## Accessibility

**Built in:** the inherited menu keyboard, `aria-current`, `aria-expanded` and `aria-controls` contract; collapse button labelled and pressed state; hover/focus expansion on the collapsed rail when `hoverable` (default true); Ionic menu focus management.
**You must provide:** `contentId` matching the main content, menu `items` or routes, `side`/`type`/`breakpoint`, and `menuId` when an external controller must address the menu.

## API

<!-- api:start -->
### `ngx-decaf-imenu`

Class `DcfIMenuComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `autoCloseOnNavigate` | `boolean` | `true` | no |
| `borders` | `MenuBorders` | `'all'` | no |
| `breakpoint` | `number` | `1200` | no |
| `buildHandler` | `MenuBuildHandler \| undefined` | `undefined` | no |
| `className` | `string` | `''` | no |
| `collapseButtonPosition` | `CollapseButtonPosition` | `'inline'` | no |
| `collapsed` | `boolean` | `false` | no |
| `collapsible` | `boolean` | `true` | no |
| `contentId` | `string` | — | yes |
| `disabled` | `boolean` | `false` | no |
| `filterHandler` | `MenuFilterHandler \| undefined` | `undefined` | no |
| `fixed` | `boolean` | `false` | no |
| `fixedOnly` | `boolean` | `false` | no |
| `glassEffect` | `boolean` | `false` | no |
| `hoverable` | `boolean` | `true` | no |
| `items` | `IDcfMenuItem[] \| undefined` | `undefined` | no |
| `menuId` | `string` | `''` | no |
| `refreshHandler` | `MenuRefreshHandler \| undefined` | `undefined` | no |
| `refreshing` | `boolean` | `false` | no |
| `side` | `'start' \| 'end'` | `'start'` | no |
| `swipeGesture` | `boolean` | `true` | no |
| `theme` | `Partial<IMenuTheme>` | — | no |
| `type` | `'overlay' \| 'reveal' \| 'push'` | `'overlay'` | no |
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

See the [component README](../../../src/lib/components/imenu/README.md).
