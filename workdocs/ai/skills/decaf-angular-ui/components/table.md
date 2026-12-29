---
components:
  - selector: ngx-decaf-table
    intent: Model data table with mapped columns, search, filter select, row actions and pagination or infinite scroll.
    triggers: [tabela de dados, grade de registros, data table, record grid]
    notFor:
      - when: cells should be edited inline
        use: ngx-decaf-editable-table
      - when: a compact card list is enough
        use: ngx-decaf-list
      - when: a route page hosts list and CRUD views
        use: ngx-decaf-page
---

# table

## Example

```html
<ngx-decaf-table
  [model]="product"
  [mapper]="{ name: { sequence: 1 }, price: { sequence: 2 } }"
  route="products"
  [operations]="[OperationKeys.READ, OperationKeys.UPDATE, OperationKeys.DELETE]"
  filterBy="category"
  [filterModel]="categoryOptions"
  type="paginated"
/>
```

## Common mistakes

- `model` takes an instance (`product = new Product({})`) or the registered model name, never the class. For `operations`, expose the enum to the template (`readonly OperationKeys = OperationKeys;`): plain strings fail strict templates.
- Columns derive from the object `mapper` by `sequence` (FIRST, then numeric, then LAST); the actions column exists only when row operations survive `isAllowed`.
- The filter select owns its choices and prepends the "All" reset; the explicit clear button is a separate path.
- Cell handlers receive the raw record as the model argument, not the mapped row wrapper.
- Cell values go through Angular's default sanitizer; do not route them through a trusted HTML bypass.
- Bookmark cursor latching and pagination bounds are inherited from the list pipeline.

## Accessibility

**Built in:** table caption; column headers with `scope="col"`; only cells whose column has a handler are keyboard reachable, with `role="button"`, a readable `aria-label` and Enter/Space activation; row action icons have translated `aria-label`s; empty and search-empty states.
**You must provide:** the model or data, unique mapper keys/sequences, `route`/`operations` for actions, translated locale keys and filter options.

## API

<!-- api:start -->
### `ngx-decaf-table`

Class `DcfTableComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `_data` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` | — | no |
| `_query` | `M[]` | `[]` | no |
| `allowOperations` | `boolean` | `true` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `children` | `KeyValue[]` | `[]` | no |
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
| `filterLabel` | `string` | `''` | no |
| `filterModel` | `Model \| string \| (() => Promise<SelectOption[]>) \| undefined` | `undefined` | no |
| `filterOptions` | `SelectOption[]` | `[]` | no |
| `filterOptionsMapper` | `((item: KeyValue) => SelectOption) \| undefined` | `undefined` | no |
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
| `maxContentLength` | `number` | `-1` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `CrudOperationRoles` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `pk` | `string` | `''` | no |
| `preserve` | `string[]` | `['userId']` | no |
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
| `theme` | `Partial<ITableTheme>` | — | no |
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
| `filterOptionsChange` | `SelectOption[]` |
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

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/table/README.md).
