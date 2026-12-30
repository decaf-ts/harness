---
components:
  - selector: ngx-decaf-list
    intent: Repository-backed record list with search, pagination or infinite scroll and empty/loading states.
    triggers: [lista de registros, lista pesquisável, record list, searchable list]
    notFor:
      - when: a tabular grid is needed
        use: ngx-decaf-table
      - when: cells are edited inline
        use: ngx-decaf-editable-table
      - when: a route page hosts list and CRUD views
        use: ngx-decaf-page
  - selector: ngx-decaf-list-item
    intent: One list row with title, description, icons and inline or popover CRUD actions.
    triggers: [item de lista, linha de registro, list row item, record row]
    notFor:
      - when: a full data table is needed
        use: ngx-decaf-table
      - when: the row is a menu action
        use: ngx-decaf-dropdown-item
---

# list

## Example

```html
<ngx-decaf-list
  [model]="product"
  type="paginated"
  [item]="{ tag: 'ngx-decaf-list-item', icon: 'folder-open' }"
  [operations]="[OperationKeys.READ, OperationKeys.CREATE]"
  route="products"
  [showSearchbar]="true"
  (clickEvent)="onItem($event)"
  (createEvent)="onCreate($event)"
/>

<ngx-decaf-list-item
  [item]="row"
  [operations]="[OperationKeys.READ, OperationKeys.UPDATE, OperationKeys.DELETE]"
  (clickEvent)="onRow($event)"
/>
```

## Common mistakes

- `model` takes an instance (`product = new Product({})`) or the registered model name, never the class. For `operations`, expose the enum to the template (`readonly OperationKeys = OperationKeys;`): plain strings fail strict templates.
- With `item.tag` set, records render through `ngx-decaf-renderer` with `propsFor`; without a tag, projected content renders instead.
- Explicit `item.tag` and `mapper` win over `@uilistmodel`/`@uilistprop` metadata; a model switch re-derives only the supplied tag.
- Pagination and infinite-scroll controls hide while a search is active.
- The host owns the uid as its `id`; never repeat the bare uid on the inner `ion-list`.
- On `ngx-decaf-list-item`, row click emits only when READ is allowed; with `route` it navigates to `/{route}/read/{uid}` instead of emitting.
- Labels on rows can contain host markup and stay on Angular's default sanitizer.

## Accessibility

**Built in:** searchbar and pagination carry their own labels; row actions have translated `aria-label`s; list-item rows are Ionic items with unique ids; empty and search-empty messages; popover teardown avoids a dangling focus trap.
**You must provide:** the model or `data`, `route`/`operations`, row `item`/`title`/`description`/`icon` fields, and translated locale keys.

## API

<!-- api:start -->
### `ngx-decaf-list`

Class `DcfListComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `_data` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` | — | no |
| `_query` | `M[]` | `[]` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `createButton` | `boolean` | `false` | no |
| `customSource` | `boolean` | `false` | no |
| `data` | `KeyValue[]` | `[]` | no |
| `disablePaginationPages` | `boolean` | `false` | no |
| `empty` | `Partial<IListEmptyOptions>` | — | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `filter` | `AttributeOption<M> \| undefined` | — | no |
| `filterBy` | `string` | `''` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `indexes` | `string[]` | `[]` | no |
| `initialized` | `boolean` | `false` | no |
| `inset` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `item` | `KeyValue` | — | no |
| `label` | `string \| undefined` | — | no |
| `limit` | `number` | `10` | no |
| `lines` | `'inset' \| 'full' \| 'none'` | `'full'` | no |
| `loadMoreData` | `boolean` | `true` | no |
| `loadingSpinner` | `SpinnerTypes` | `'circular'` | no |
| `loadingText` | `string \| undefined` | `undefined` | no |
| `locale` | `string` | `'component.list'` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `CrudOperationRoles` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `pk` | `string` | `''` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `scrollPosition` | `'bottom' \| 'top'` | `'bottom'` | no |
| `scrollThreshold` | `string` | `'15%'` | no |
| `searchbarHeight` | `string` | `''` | no |
| `searchbarPlaceholder` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showRefresher` | `boolean` | `true` | no |
| `showSearchbar` | `boolean` | `true` | no |
| `showShortcutBadge` | `boolean` | `false` | no |
| `sortBy` | `string` | `''` | no |
| `sortDirection` | `OrderDirection` | `OrderDirection.DSC` | no |
| `source` | `IListSnapshotSource \| undefined` | `undefined` | no |
| `start` | `number` | `0` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<IListTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `truncatePaginationPages` | `boolean` | `true` | no |
| `type` | `'infinite' \| 'paginated'` | `ListComponentsTypes.PAGINATED` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `_dataChange` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `createEvent` | `IBaseCustomEvent` |
| `dataChange` | `KeyValue[]` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
| `indexesChange` | `string[]` |
| `initializedChange` | `boolean` |
| `isDarkModeChange` | `boolean` |
| `itemChange` | `KeyValue` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `loadMoreDataChange` | `boolean` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `paramsChange` | `{}` |
| `pkChange` | `string` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-list-item`

Class `DcfListItemComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `actions` | `'popover' \| 'inline'` | `'inline'` | no |
| `button` | `boolean` | `true` | no |
| `className` | `string` | `''` | no |
| `content` | `TemplateRef<unknown> \| undefined` | `undefined` | no |
| `description` | `string \| undefined` | `undefined` | no |
| `emitEvent` | `boolean` | `false` | no |
| `icon` | `string` | `''` | no |
| `iconSlot` | `'start' \| 'end'` | `'start'` | no |
| `info` | `string \| undefined` | `undefined` | no |
| `isModalChild` | `boolean` | `false` | no |
| `item` | `KeyValue \| undefined` | `undefined` | no |
| `lines` | `'inset' \| 'full' \| 'none'` | `'full'` | no |
| `locale` | `string` | `'component.list_item'` | no |
| `mapper` | `MapperLike` | — | no |
| `model` | `KeyValue \| undefined` | `undefined` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `option` | `{ title: string; description?: string } \| undefined` | `undefined` | no |
| `pk` | `string` | `''` | no |
| `route` | `string` | `''` | no |
| `subinfo` | `string \| undefined` | `undefined` | no |
| `theme` | `Partial<IListItemTheme>` | — | no |
| `title` | `string \| undefined` | `undefined` | no |
| `translatable` | `boolean` | `false` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IListItemCustomEvent` |

<!-- api:end -->

## More

See the [list README](../../../src/lib/components/list/README.md) and the [list-item README](../../../src/lib/components/list/list-item/README.md).
