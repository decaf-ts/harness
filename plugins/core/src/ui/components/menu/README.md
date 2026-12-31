# menu

`ngx-decaf-harness-menu` (`DcfHarnessMenuComponent`, `@decaf-ts/harness-core/ui`): the one menu of the
harness. The caller gives the rows; it draws them, places the boxes and reads the keys.

From `src/ui` import it from `@decaf-ts/harness-core/ui/menu`, an entry that imports no `@harness/*`:
`@decaf-ts/harness-core/ui` imports `src/ui`, so it would close a cycle there. Plugins keep `@decaf-ts/harness-core/ui`.

```html
<ngx-decaf-harness-menu
  [open]="!!menu()"
  [point]="menu()?.point ?? null"
  label="harness.x.menu.label"
  [items]="items()"
  (selectEvent)="run($event)"
  (actionEvent)="pin($event)"
  (closeEvent)="menu.set(null)"
/>
```

```ts
const items: IHarnessMenuItem[] = [
  { id: "open-with", icon: "apps", label: "harness.x.openWith", children: [
    { id: "code", label: "VS Code", literal: true, icon: "data:image/png;base64,...",
      action: { icon: "pin", label: "harness.x.pin", params: { app: "VS Code" }, pressed: false } },
  ] },
  { id: "delete", icon: "trash", label: "harness.x.delete", danger: true, separatorBefore: true },
];
```

| Input | Meaning |
|:--|:--|
| `open` | whether it is shown; the caller sets it back on `closeEvent` |
| `items` | rows: `id` (unique in the menu), `label`, `literal`, `icon` (name or image address), `title` (tooltip), `danger`, `separatorBefore`, `disabled`, `checked`, `children`, `action`, `key` (one letter), `hint` (muted text at the row end, such as `Ctrl+P` or the current value) |
| `items` `indent` | optional indentation step of a row (0 or absent: none), for a flat list with levels such as document headings; adds `0.75rem` per step to the row's padding |
| `label` | text key of the name of the menu; also the placeholder of the search field, so it must read well as a filter name |
| `labelParams` | values of the translation of `label` |
| `point` | opens at a point (right click) |
| `anchor` | else opens under this trigger |
| `placement` | preferred side of the first box: `"bottom"` (default) or `"top"`; the library dropdown flips it when there is no room, and a `point` or `beside` ignores it |
| `beside` | the first box opens beside `anchor` (right, else left, else over it), for a row of another panel; a press outside it and the anchor closes it; it takes no focus, the caller moves it for the keys |
| `searchable` | field on top that filters the rows: a combobox and a list |
| `uid` | id of the first box, for the `aria-controls` of the trigger |
| `testId` | starts the `data-testid` of the box, of each row (`<testId>-<id>`) and action (`…-action`) |
| `panelTestId` | `data-testid` of the box when it is not `testId` |
| `theme`, `className` | classes; `harnessMenuTheme` is the default class map, exported for a slot override |

`selectEvent` (the row; `closeEvent` comes first), `actionEvent` (the row whose second action was used; the
menu stays), `closeEvent`. `harnessMenuPoint(event)` gives the `point` of a `contextmenu` event and of
Shift+F10 or the ContextMenu key (`null` for any other key).

## Behaviour

- The first box is capped at 20rem (320 px) and never grows past the space the window leaves; when the layout
  clamps it, it scrolls its own content. `placement="top"` asks the first box to open above the trigger; the
  library dropdown flips it below when there is no room above and more below. `point` and `beside` ignore it.
- A searchable menu puts a field on top of a listbox with a magnifier at its start: the box is a flex column, only the list shrinks and
  scrolls, and the field stays in view on top also when the overlay clamps the box in a short window. The field
  takes the focus on opening and filters the rows without regard to case (on the translated label); an empty
  result shows `harness.menu.empty` with `role="status"`. The checked row starts as the pointed row and is
  scrolled into view. Arrows, Home, End, Enter and Escape work from the field, and closing gives the focus back
  to the trigger. The placeholder is the translation of `label`.
- A row with `children` opens a box beside it: on the right, else on the left; with room for neither it goes
  under the row, over the first menu. The first menu stays. It opens on hover, click, ArrowRight or Enter.
  Crossing other rows closes it only after 250 ms, so the pointer can go to the box.
- Keys: arrows, Home, End, Enter, Escape; ArrowRight and ArrowLeft open and leave a box, or reach the second
  action of a row. Closing gives the focus back.
- A row with `key` (one letter) draws it at the end of the row, after the check and before the chevron: capital,
  muted as `trail`, hidden from the accessible name, and named by `aria-keyshortcuts`. While the menu is open,
  pressing that letter with no Ctrl, Alt or Meta runs the enabled row of the focused level as a click does: a
  row with `children` opens its box with the focus in it, a leaf is chosen and closes the menu. Lower and upper
  case are the same key. A disabled row, a box beside another one (its own level only) and a searchable menu
  (the field keeps the letter) are not touched. A second action button stays at the end of the row.

## What the library dropdown does not do

`ngx-decaf-dropdown` draws the first box (top layer, flip, click outside, Tab). Added here: opening at a
point, boxes beside it (its overlay only goes above or below), the keys across boxes. Its panel is always
`role="menu"`; a searchable menu changes it to `dialog` on the element. At a point too low for the whole menu,
the point moves up (the overlay alone would shrink and scroll it). The search field is a native `input`: it is a
combobox with `aria-activedescendant`, which `ngx-decaf-searchbar` does not set.
`ngx-decaf-dropdown-item` is not used: it forwards no `aria-haspopup`, `aria-expanded`, `tabindex` or
`option` role to its button.

## Do not regress

- Every click and key of a row stops there: the dropdown would close the menu or move in the wrong box.
- A new `point` builds the box again, so a second right click places it anew.
- The library dropdown reads no letter (`handleMenuKeydown` only knows the arrows, Home and End): one press of a
  key runs one row, at the level of the focus, and nothing else.

Not done, not closed: rows added by another plugin (the list is plain data, so a slot can join it later).

Contract spec: `menu.component.spec.ts` (`npm run test:frontend`).

## When to use it

A context menu, a row menu, a small list of actions or a small selector of values, with optional
submenus and search. The caller gives the rows; the menu draws them, places the boxes and reads the keys.

## Words

menu, menu de contexto, menu de linha, lista de ações, submenu, context menu, row menu, actions menu

## Not for

- A form field that selects one value: the library `ngx-decaf-select`.
- The model or effort selector of the chat: the panel of `plugins/chat/src/ui/components/model-selector`.
- A tab of the right panel: the side-panel `@panel` contract.

## Example

```html
<ngx-decaf-harness-menu
  [open]="!!menu()"
  [point]="menu()?.point ?? null"
  label="harness.x.menu.label"
  [items]="items()"
  (selectEvent)="run($event)"
  (closeEvent)="menu.set(null)"
/>
```

## Common mistakes

- The caller owns `open`: set it back on `closeEvent`.
- Row `id` values must be unique within the menu.
- `closeEvent` comes before `selectEvent`: when it clears the caller's target, keep a copy of that target before the menu opens and use the copy in `selectEvent`. `actionEvent` keeps the menu open.
- A searchable menu keeps the typed letters; do not add your own key handler in front of it.

## Accessibility

**Built in:** `role="menu"` (changed to `dialog` when searchable), arrow, Home, End, Enter and
Escape keys with focus returned on close, a search field that is a combobox with
`aria-activedescendant`, and `aria-keyshortcuts` on rows with a `key`. **You must provide:** a
translated `label` that names the menu and, for an icon-only trigger, an accessible name on the trigger.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `anchor` | `HTMLElement \| null` | `null` | no |
| `beside` | `boolean` | `false` | no |
| `className` | `string` | `""` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `items` | `readonly IHarnessMenuItem[]` | — | yes |
| `label` | `string` | — | yes |
| `labelParams` | `Readonly<Record<string, string>> \| undefined` | `undefined` | no |
| `locale` | `string` | `""` | no |
| `open` | `boolean` | `false` | no |
| `panelTestId` | `string \| undefined` | `undefined` | no |
| `placement` | `HarnessMenuPlacement` | `"bottom"` | no |
| `point` | `IHarnessMenuPoint \| null` | `null` | no |
| `refreshing` | `boolean` | `false` | no |
| `searchable` | `boolean` | `false` | no |
| `testId` | `string` | `"harness-menu"` | no |
| `theme` | `Partial<IHarnessMenuTheme>` | — | no |
| `uid` | `string` | `'dcf-harness-menu-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `actionEvent` | `IHarnessMenuItem` |
| `closeEvent` | `void` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `selectEvent` | `IHarnessMenuItem` |

<!-- api:end -->
