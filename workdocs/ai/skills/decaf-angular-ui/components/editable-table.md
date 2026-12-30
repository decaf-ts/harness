---
components:
  - selector: ngx-decaf-editable-table
    intent: Table whose cells are inline form inputs, with per-row add and remove actions.
    triggers: [tabela editável, tabela com edição inline, editable table, inline editable grid]
    notFor:
      - when: read-only rows with CRUD actions are enough
        use: ngx-decaf-table
      - when: a compact card list fits better
        use: ngx-decaf-list
---

# editable-table

## Example

```html
<ngx-decaf-editable-table
  [columns]="columns"
  [(rows)]="rows"
  [newRowFactory]="createRow"
  (cellEditEvent)="onEdit($event)"
  (rowAddedEvent)="onAdd($event)"
  (rowRemovedEvent)="onRemove($event)"
/>
```

## Common mistakes

- `rows` is a two-way model; do not clear it in `ngOnDestroy`.
- Numeric columns coerce non-finite raw input to `0`; `rawValue` preserves the typed string while `value` carries the coerced number.
- `showSearchbar` and `allowOperations` default to `false`; opt in explicitly.
- `required` defaults to `true`, hiding the inline clear button in date and time cells.
- `readonly` and `disabled` gate row addition and removal, not only the inputs.

## Accessibility

**Built in:** every cell has a visually hidden label paired with its `for` id; remove buttons carry translated labels with the row index; the table has a translated caption; inputs keep the library focus and invalid contract.
**You must provide:** unique column keys, translated `labelKey`, `removeRowLabel`, `addRowLabel`, `removeColumnLabel` and `tableCaption` keys, and initial `rows`/`columns`.

## API

<!-- api:start -->
### `ngx-decaf-editable-table`

Class `DcfEditableTableComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `_data` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` | — | no |
| `_query` | `M[]` | `[]` | no |
| `addRowLabel` | `string` | `'component.editable_table.add_row'` | no |
| `allowAdd` | `boolean` | `true` | no |
| `allowOperations` | `boolean` | `false` | no |
| `allowRemove` | `boolean` | `true` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `children` | `KeyValue[]` | `[]` | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `columns` | `IEditableTableColumn[]` | `[]` | no |
| `createButton` | `boolean` | `false` | no |
| `customSource` | `boolean` | `false` | no |
| `data` | `KeyValue[]` | `[]` | no |
| `disablePaginationPages` | `boolean` | `false` | no |
| `disabled` | `boolean` | `false` | no |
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
| `newRowFactory` | `((rows: Record<string, unknown>[], columns: IEditableTableColumn[]) => Record<string, unknown>) \| undefined` | `undefined` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `CrudOperationRoles` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `pk` | `string` | `''` | no |
| `preserve` | `string[]` | `['userId']` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `readonly` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `removeColumnLabel` | `string` | `'component.editable_table.remove_column'` | no |
| `removeRowLabel` | `string` | `'component.editable_table.remove_row'` | no |
| `required` | `boolean` | `true` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `rows` | `Record<string, unknown>[]` | `[]` | no |
| `scrollPosition` | `'bottom' \| 'top'` | `'bottom'` | no |
| `scrollThreshold` | `string` | `'15%'` | no |
| `searchbarHeight` | `string` | `''` | no |
| `searchbarPlaceholder` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showRefresher` | `boolean` | `true` | no |
| `showSearchbar` | `boolean` | `false` | no |
| `showShortcutBadge` | `boolean` | `false` | no |
| `sortBy` | `string` | `''` | no |
| `sortDirection` | `OrderDirection` | `OrderDirection.DSC` | no |
| `source` | `IListSnapshotSource \| undefined` | `undefined` | no |
| `start` | `number` | `0` | no |
| `subType` | `string \| undefined` | — | no |
| `tableCaption` | `string` | `'component.editable_table.title'` | no |
| `theme` | `Partial<IEditableTableTheme>` | — | no |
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
| `allowAddChange` | `boolean` |
| `allowRemoveChange` | `boolean` |
| `cellEditEvent` | `IEditableTableCellEditEvent` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `createEvent` | `IBaseCustomEvent` |
| `dataChange` | `KeyValue[]` |
| `disabledChange` | `boolean` |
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
| `readonlyChange` | `boolean` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `rowAddedEvent` | `IEditableTableRowEvent` |
| `rowRemovedEvent` | `IEditableTableRowEvent` |
| `rowsChange` | `Record<string, unknown>[]` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/editable-table/README.md).
