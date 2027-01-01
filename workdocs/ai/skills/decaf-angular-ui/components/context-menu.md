---
components:
  - selector: ngx-decaf-context-menu
    intent: Data-driven context menu that opens on right click over its projected area, at a given point, or anchored beside a trigger.
    triggers: [menu de contexto, right click menu, context menu, menu de ações com submenu, searchable action menu]
    notFor:
      - when: the panel holds static markup with no search, submenu or shortcut needed
        use: ngx-decaf-dropdown
      - when: a navigation sidebar tree is needed
        use: ngx-decaf-menu
---

# context-menu

## Example

```html
<ngx-decaf-context-menu [items]="items()" label="files.menu" (selectEvent)="run($event)">
  <div class="p-4">Right click here</div>
</ngx-decaf-context-menu>
```

## Common mistakes

- `items` is required; `selectEvent` emits the chosen row after `closeEvent` fires.
- Destructive rows set `danger: true` on the item.
- Put `data-dcf-native-context-menu` on an element inside the area to keep the browser menu there.
- Nested menus: the innermost area wins.

## Accessibility

**Built in:** `role="menu"` with `menuitem` / `menuitemcheckbox` / `menuitemradio` rows (or a `dialog` with `combobox` + `listbox` when `searchable`), arrow/Home/End/Enter/Escape navigation, focus returned on close.
**You must provide:** a translated `label` when the menu context is not obvious.

## API

<!-- api:start -->
### `ngx-decaf-context-menu`

Class `DcfContextMenuComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `anchor` | `HTMLElement \| null` | `null` | no |
| `beside` | `boolean` | `false` | no |
| `className` | `string` | `''` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `items` | `readonly IContextMenuItem[]` | — | yes |
| `label` | `string` | `''` | no |
| `labelParams` | `Readonly<Record<string, string>> \| undefined` | `undefined` | no |
| `locale` | `string` | `''` | no |
| `open` | `boolean` | `false` | no |
| `placement` | `ContextMenuPlacement` | `'bottom'` | no |
| `point` | `IContextMenuPoint \| null` | `null` | no |
| `refreshing` | `boolean` | `false` | no |
| `searchable` | `boolean` | `false` | no |
| `theme` | `Partial<IContextMenuTheme>` | — | no |
| `uid` | `string` | `'dcf-context-menu-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `actionEvent` | `IContextMenuItem` |
| `closeEvent` | `void` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `selectEvent` | `IContextMenuItem` |

<!-- api:end -->
