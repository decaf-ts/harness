---
components:
  - selector: ngx-decaf-pagination
    intent: Page navigation control with numbered pages, ellipsis truncation, previous/next and a bookmark cursor mode.
    triggers: [paginação de lista, navegação por páginas, page navigation, pagination controls]
    notFor:
      - when: the whole list with search and paging is needed
        use: ngx-decaf-list
      - when: a table pager is needed
        use: ngx-decaf-table
---

# pagination

## Example

```html
<ngx-decaf-pagination
  [totalPages]="10"
  [(current)]="page"
  [truncatePages]="true"
  [disablePages]="false"
  (clickEvent)="onPage($event)"
/>
```

## Common mistakes

- `totalPages` is required; no pager renders for `totalPages <= 1`, `0` or `NaN`.
- `next()` compares against the last page, never the truncated button count; both ellipses stay in the window.
- In bookmark mode `next()` needs a non-empty `nextBookmark` and may advance past `totalPages`; previous hides while the bookmark is `''` or `'nil'`.
- `disablePages` forces truncation on even when `truncatePages` is false and shows previous/next labels.
- The inner container never repeats the host `uid` id.
- `clickEvent` carries `{ name: 'click', data: { direction, page }, component }`.

## Accessibility

**Built in:** `<nav>` with translated `aria-label`; page and arrow controls are keyboard operable (Enter/Space); `aria-current="page"` on the current page; `aria-disabled` on the exhausted previous control; accepted navigation focuses the bound `table` element.
**You must provide:** `totalPages`, the two-way `current` model, translated `component.pagination.*` keys, and a `table` ref when focus retention matters.

## API

<!-- api:start -->
### `ngx-decaf-pagination`

Class `DcfPaginationComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `bookMarkPagination` | `boolean` | `false` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `current` | `number` | `1` | no |
| `disablePages` | `boolean` | `false` | no |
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
| `name` | `string` | `'PaginationComponent'` | no |
| `nextBookmark` | `string` | `''` | no |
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
| `table` | `ElementRef<HTMLElement> \| undefined` | `undefined` | no |
| `theme` | `Partial<IPaginationTheme>` | — | no |
| `title` | `string` | `''` | no |
| `totalPages` | `number` | — | yes |
| `translatable` | `boolean` | `true` | no |
| `truncatePages` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IPaginationCustomEvent` |
| `currentChange` | `number` |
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

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/pagination/README.md).
