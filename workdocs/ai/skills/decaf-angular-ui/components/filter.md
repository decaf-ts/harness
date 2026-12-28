---
components:
  - selector: ngx-decaf-filter
    intent: Three-step filter query builder over model indexes with suggestion dropdown, chips and sort picker.
    triggers: [construtor de filtros, filtro por condições, filter query builder, advanced filter bar]
    notFor:
      - when: a simple text search is enough
        use: ngx-decaf-searchbar
      - when: a list or table with a filter select is needed
        use: ngx-decaf-table
---

# filter

## Example

```html
<ngx-decaf-filter
  [model]="CategoryModel"
  [conditions]="['Equal', 'Contains']"
  [multiple]="true"
  (filterEvent)="onQuery($event)"
  (searchEvent)="onSearch($event)"
/>
```

## Common mistakes

- In a narrow container (side panel) the sort picker shares the row and cuts the chips: set `[disableSort]="true"`.
- Indexes come from `Model.indexes`; with no indexes only the embedded searchbar renders.
- `[multiple]="false"` rejects a second filter and disables the input until reset.
- `submit()` emits a copy of committed filters only; with none, `query` is `undefined` while `sort` still carries values.
- Chip removal is positional (`removeFilter(index)`); removing any chip restarts a mid-build.
- `sortOptions` is read-only; the merged list lives in `mergedSortOptions`.
- The free-text input is a native element on purpose; the input look lives on the filter container.

## Accessibility

**Built in:** combobox/listbox semantics with `aria-expanded`, `aria-controls`, `aria-activedescendant` and `role="option"` plus `aria-selected`; Arrow/Home/End/Escape keyboard navigation; translated input label and icon labels; a live status announces when there are no suggestions.
**You must provide:** a model with indexes, translated operator and index keys, `conditions`/`sortOptions` and both `filterEvent`/`searchEvent` handlers.

## API

<!-- api:start -->
### `ngx-decaf-filter`

Class `DcfFilterComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `conditions` | `FilterCondition[]` | `[ 'Equal', 'Contains', 'Not Contains', 'Greater Than', 'Less Than', 'Not Equal', ]` | no |
| `disableSort` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `true` | no |
| `name` | `string` | `'FilterComponent'` | no |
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
| `sortDirection` | `OrderDirection` | `OrderDirection.ASC` | no |
| `sortOptions` | `{ label: string; value: string }[]` | `[]` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<IFilterTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `string` | `''` | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `eventsChange` | `CallbackRegistry` |
| `filterEvent` | `IFilterQuery \| undefined` |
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
| `searchEvent` | `string` |
| `sortDirectionChange` | `OrderDirection` |
| `valueChange` | `string` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/filter/README.md).
