---
components:
  - selector: ngx-decaf-dropdown
    intent: Positioned menu panel anchored to a trigger, holding a list of actions or choices.
    triggers: [menu suspenso, menu de ações, dropdown menu, action menu panel]
    notFor:
      - when: the choice is a form field value
        use: ngx-decaf-select
      - when: a navigation sidebar tree is needed
        use: ngx-decaf-menu
      - when: a side panel with filters or details is needed
        use: ngx-decaf-offcanvas
      - when: the menu opens by right click on an area or needs submenus, search or shortcut keys
        use: ngx-decaf-context-menu
  - selector: ngx-decaf-dropdown-item
    intent: One action row inside ngx-decaf-dropdown that emits a click or navigates to a route.
    triggers: [item de menu suspenso, opção de menu de ações, dropdown item, menu option row]
    notFor:
      - when: a standalone action outside a menu is needed
        use: ngx-decaf-button
      - when: a navigation tree row is needed
        use: ngx-decaf-menu
---

# dropdown

## Example

```html
<button
  type="button"
  id="account-trigger"
  aria-haspopup="menu"
  aria-controls="account-menu"
  [attr.aria-expanded]="open()"
  (click)="open.set(!open())"
>Conta</button>

<ngx-decaf-dropdown id="account-menu" [isOpen]="open()" ariaLabel="Conta" (closeEvent)="open.set(false)">
  <ngx-decaf-dropdown-item (clickEvent)="edit()">Editar</ngx-decaf-dropdown-item>
  <ngx-decaf-dropdown-item [route]="'/settings'">Configurações</ngx-decaf-dropdown-item>
  <ngx-decaf-dropdown-item [disabled]="true">Indisponível</ngx-decaf-dropdown-item>
</ngx-decaf-dropdown>
```

## Common mistakes

- The panel renders nothing while `isOpen` is false; the consumer owns the toggle.
- Outside-click identifies the own toggle from the focused element / `aria-controls` pointing at the panel `id`; keep the `.dropdown-toggle` fallback for older triggers.
- An item with a non-empty `route` navigates and does not emit `clickEvent`.
- Each item is a single always-present button; do not wrap it in `@if`/`@else` or use `routerLink`.
- Setting `checked` turns the item into `role="menuitemradio"` with `aria-checked`.

## Accessibility

**Built in:** `role="menu"` panel with `ariaLabel`/`ariaLabelledBy`; items are `menuitem` or `menuitemradio`; opening focuses the first enabled item; Arrow keys wrap, Home/End jump, Escape closes and restores focus, Tab closes without trapping; outside click closes.
**You must provide:** `aria-expanded` and `aria-controls` on the trigger, a panel name (`ariaLabel` or `ariaLabelledBy`) when the trigger text is not enough, `ariaLabel` on icon-only items, and disabled state where the action is unavailable.

## API

<!-- api:start -->
### `ngx-decaf-dropdown`

Class `DcfDropdownComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `anchor` | `HTMLElement \| ElementRef<HTMLElement> \| null` | `null` | no |
| `ariaLabel` | `string \| undefined` | `undefined` | no |
| `ariaLabelledBy` | `string \| undefined` | `undefined` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `id` | `string \| undefined` | `undefined` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `isOpen` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<IDropdownTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `closeEvent` | `void` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
| `initializedChange` | `boolean` |
| `isDarkModeChange` | `boolean` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-dropdown-item`

Class `DcfDropdownItemComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `ariaLabel` | `string \| undefined` | `undefined` | no |
| `baseClassName` | `string` | `''` | no |
| `checked` | `boolean \| undefined` | `undefined` | no |
| `className` | `string` | `''` | no |
| `disabled` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `theme` | `Partial<IDropdownItemTheme>` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `Event` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/dropdown/README.md).
